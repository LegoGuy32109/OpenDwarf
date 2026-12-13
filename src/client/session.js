// @ts-check

/**
 * Hosting, joining, and reporting: it starts the world host or joins one as a
 * guest, lists the visitors' worlds on the admin page, loads the join QR code,
 * and runs the host diagnostics and the telemetry reports. `network.js` owns the
 * WebRTC and the world sync; this file wires them to the shared `ctx`.
 */

import { build } from "./build.js";
import { startUpdateCheck } from "./update-check.js";
import { isOffline } from "./offline.js";
import { joinWorld, startHost } from "./network.js";
import { frameLine, spikeMetrics, summaryMetrics } from "./frame-stats.js";
import { rememberedLine, worldTerrainLine } from "./terrain-diagnostics.js";

/** @typedef {import('./client-context.js').Context} Context */

/** @param {Context} ctx @param {string} id */
export function joinSession(ctx, id) {
  const { scene } = ctx;
  ctx.guest?.close();
  scene.presentation.reset();
  scene.sessionId = id;
  ctx.guest = joinWorld(
    scene,
    id,
    (message) => showUnavailableWorld(ctx, message),
  );
}

/** @param {Context} ctx @param {string} message */
function showUnavailableWorld(ctx, message) {
  const dialog = document.createElement("dialog");
  dialog.className = "world-unavailable";
  dialog.setAttribute("aria-labelledby", "world-unavailable-title");
  const title = document.createElement("h2");
  title.id = "world-unavailable-title";
  title.textContent = message;
  const start = document.createElement("button");
  start.textContent = "Start my own world";
  start.addEventListener("click", () => {
    // The shell's <base> can point to the asset CDN. Play on this origin.
    location.assign(new URL(build.base, location.origin));
  });
  for (const type of ["keydown", "keyup"]) {
    dialog.addEventListener(type, (event) => event.stopPropagation());
  }
  if (ctx.joinRoute) {
    dialog.addEventListener("cancel", (event) => event.preventDefault());
  }
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.append(title, start);
  ctx.gameRoot.append(dialog);
  dialog.showModal();
}

/** @param {Context} ctx */
export function startAdminList(ctx) {
  const { scene, ui } = ctx;
  ui.sessions.open = true;
  setInterval(() => {
    const metrics = scene.metrics;
    if (!metrics) return;
    const samples = [...metrics.rttMs].sort((a, b) => a - b);
    const median = samples.length
      ? samples[Math.floor(samples.length / 2)]
      : null;
    const p95 = samples.length
      ? samples[Math.ceil(samples.length * 0.95) - 1]
      : null;
    ui.sessions.stats = `WebRTC · route ${metrics.route} · join ${
      metrics.joinMs ?? "…"
    } ms · RTT median ${median ?? "…"} ms · p95 ${
      p95 ?? "…"
    } ms (${samples.length} samples)`;
  }, 500);
  const refresh = async () => {
    try {
      // The URL is constructed from build.apiUrl by this module, using the shell-configured origin.
      // fallow-ignore-next-line security-sink
      const response = await fetch(build.apiUrl("sessions"));
      const data = await response.json();
      ui.sessions.items = data.sessions.map((
        /** @type {{id:string}} */ item,
      ) => ({
        id: item.id,
      }));
      ui.sessions.status = data.sessions.length
        ? "Choose a world to join"
        : "No active visitors";
    } catch {
      ui.sessions.status = "Sessions unavailable";
    }
  };
  void refresh();
  setInterval(() => void refresh(), 5000);
}

/**
 * Load the join QR code as a texture. The shell serves it as an SVG, which a
 * canvas draws at a fixed size. A data URL keeps the canvas from tainting.
 * @param {Context} ctx
 * @param {string} url @param {{setQr:(source:TexImageSource|null)=>void}} renderer
 */
async function loadQr(ctx, url, renderer) {
  // The URL is constructed from build.apiUrl by this module, using the shell-configured origin.
  // fallow-ignore-next-line security-sink
  const response = await fetch(url);
  const svg = await response.text();
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await picture.decode();
  const surface = document.createElement("canvas");
  surface.width = surface.height = 384;
  const context = surface.getContext("2d");
  if (!context) return;
  context.imageSmoothingEnabled = false;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 384, 384);
  context.drawImage(picture, 0, 0, 384, 384);
  renderer.setQr(surface);
  ctx.ui.qrReady = true;
}

/**
 * Start the world host for this tab: its session, the corner NPC, the first
 * terrain, and the join link with its QR code.
 * @param {Context} ctx @param {{setQr:(source:TexImageSource|null)=>void}|null} renderer
 */
export function startHosting(ctx, renderer) {
  const { scene, ui } = ctx;
  scene.sessionId = crypto.randomUUID();
  ctx.host = startHost(scene, scene.sessionId, {
    simulation: ctx.simulation ?? undefined,
    running: (id) => id === scene.localId && ctx.stamina.sprint,
    musicPosition: () => ctx.music.position(),
  });
  // The host's player is the conductor; every guest hears the track it starts.
  // A tab that joins another world follows that world's cue instead.
  if (!ctx.joinRoute) ctx.music.onTrackStart((track) => ctx.host?.cue(track));
  // With no network the world is single player: no join link, QR code, or update check. A reload
  // with the network back starts them (docs/features/offline.md).
  ui.offline = isOffline();
  const link = build.joinLink(scene.sessionId, location.origin);
  ui.qrUrl = ui.offline ? "" : build.apiUrl(
    `qr/${scene.sessionId}?link=${encodeURIComponent(link)}`,
  );
  const params = new URL(location.href).searchParams;
  // Specs hide the host tools, which sit in screenshots, unless they ask with `?tools=1`.
  ui.hostTools = !params.has("harness") || params.has("tools");
  // `navigator.onLine` is true on a network with no route out, so the QR request, the first call
  // to the shell, also tells: a request that cannot be made means this world is offline.
  if (renderer && !ui.offline) {
    loadQr(ctx, ui.qrUrl, renderer).catch((error) => {
      if (error instanceof TypeError) ui.offline = true;
    });
  }
  startUpdateCheck({
    host: !ui.offline,
    build: build.identity,
    url: build.apiUrl("status"),
    onNewer: () => {
      ui.updateAvailable = true;
    },
  });
}

/** Once a second, while the diagnostics overlay is open, read the host's network stats into its text. @param {Context} ctx */
export function startDiagnostics(ctx) {
  let previousBytes = 0;
  let previousTime = performance.now();
  setInterval(() => {
    const { host, ui, frameStats, frameInfo } = ctx;
    if (!ui.diagnosticsOpen) return;
    const frame = frameLine(frameStats.snapshot(), frameInfo.quads);
    if (!host) {
      ui.diagnostics = `GUEST  F3 close\n${build.line}\n${frame}`;
      return;
    }
    void host.diagnostics().then((stats) => {
      const now = performance.now();
      const bytes = stats.connections.reduce(
        (sum, connection) => sum + connection.bytesSent,
        0,
      );
      const upload = Math.max(0, bytes - previousBytes) * 1000 /
        Math.max(1, now - previousTime);
      previousBytes = bytes;
      previousTime = now;
      const queued = stats.connections.reduce(
        (sum, connection) =>
          sum + connection.bufferedAmount + connection.motionBufferedAmount,
        0,
      );
      const remembered = rememberedLine(stats.connections);
      ui.diagnostics = `HOST  F3 close\n${build.line}\n${frame}` +
        `\npeers ${
          stats.connections.filter((connection) => connection.connected).length
        }` +
        `\nPayload ${Math.round(upload / 1024)} KiB/s  queued ${
          Math.round(queued / 1024)
        } KiB` +
        `\nJoin failures ${stats.joinFailures}` +
        `\n${worldTerrainLine(ctx.scene.world)}` +
        (remembered ? `\n${remembered}` : "");
    }).catch(() => {});
  }, 1000);
}

/**
 * Report a summary every ten seconds and each connection change to the shell.
 * Telemetry is on by default so the admin dashboard shows how sessions run;
 * `?telemetry=0` turns it off. Test pages mark their reports so they can be told
 * apart.
 * @param {Context} ctx
 */
export function startTelemetry(ctx) {
  const { scene, frameStats, frameInfo } = ctx;
  const params = new URL(location.href).searchParams;
  if (params.get("telemetry") === "0") return;
  const test = params.get("test") === "1" || params.has("harness");
  const commit = /^[0-9a-f]{7,40}$/i.test(build.identity.commit)
    ? build.identity.commit
    : undefined;
  /** @param {"summary"|"connection"|"error"|"spike"} kind @param {Record<string,unknown>} fields */
  const report = (kind, fields = {}) => {
    if (!scene.sessionId) return;
    // The URL is constructed from build.apiUrl by this module, using the shell-configured origin.
    // fallow-ignore-next-line security-sink
    void fetch(build.apiUrl("telemetry"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind,
        session: scene.sessionId,
        participant: scene.localId,
        role: ctx.isAdmin ? "guest" : "host",
        test,
        commit,
        ...fields,
      }),
      keepalive: true,
    }).catch(() => {});
  };
  scene.telemetry = report;
  let lastConnection = "";
  setInterval(() => {
    const status = ctx.isAdmin
      ? /retry|disconnect|failed/i.test(scene.status)
        ? "reconnecting"
        : scene.localId.startsWith("peer-")
        ? "connected"
        : "connecting"
      : "hosting";
    if (status !== lastConnection) {
      lastConnection = status;
      report("connection", { status, route: scene.metrics?.route ?? "none" });
    }
    const orderedRtt = [...(scene.metrics?.rttMs ?? [])].sort((a, b) => a - b);
    const snapshot = frameStats.snapshot();
    void (async () => {
      const stats = await ctx.host?.diagnostics();
      report("summary", {
        status,
        route: scene.metrics?.route ?? "none",
        players: Object.keys(scene.world.players).length,
        frameMeanMs: snapshot.meanMs,
        frameMaxMs: snapshot.maxMs,
        metrics: summaryMetrics(snapshot, frameInfo),
        rttMs: orderedRtt[Math.floor(orderedRtt.length / 2)] ?? null,
        bytesSent: stats?.connections.reduce(
          (sum, connection) => sum + connection.bytesSent,
          0,
        ) ?? 0,
        queuedBytes: stats?.connections.reduce(
          (sum, connection) =>
            sum + connection.bufferedAmount + connection.motionBufferedAmount,
          0,
        ) ?? 0,
      });
    })().catch(() => report("error", { status: "metrics-failed" }));
  }, 10_000);
  frameStats.onSpike = (spike) =>
    report("spike", {
      status: "slow-frame",
      detail: `${spike.entry.phase} ${spike.entry.ms.toFixed(0)} ms`,
      metrics: spikeMetrics(spike),
    });
  globalThis.addEventListener(
    "error",
    (event) => {
      const error = /** @type {ErrorEvent} */ (event);
      report("error", {
        status: "script-error",
        detail: errorDetail(
          error.error,
          error.message,
          error.filename,
          error.lineno,
        ),
      });
    },
  );
  globalThis.addEventListener(
    "unhandledrejection",
    (event) =>
      report("error", {
        status: "unhandled-rejection",
        detail: errorDetail(
          /** @type {PromiseRejectionEvent} */ (event).reason,
        ),
      }),
  );
}

/**
 * An error's name, message and file:line for a telemetry `detail`. The shell
 * also reduces a URL to file:line and cuts the text to 160 characters.
 * @param {unknown} error @param {string} [message] @param {string} [file] @param {number} [line]
 */
function errorDetail(error, message, file, line) {
  const known = error && typeof error === "object"
    ? /** @type {{name?:unknown,message?:unknown,stack?:unknown}} */ (error)
    : null;
  const name = typeof known?.name === "string" ? known.name : "Error";
  const text = typeof known?.message === "string"
    ? known.message
    : message ?? (typeof error === "string" ? error : "");
  const place = errorLocation(known, file, line);
  return `${name}: ${text}${place ? ` at ${place}` : ""}`.slice(0, 160);
}

/** @param {{stack?:unknown}|null} known @param {string|undefined} file @param {number|undefined} line */
function errorLocation(known, file, line) {
  let place = file
    ? `${file.split(/[?#]/)[0].split("/").pop()}:${line ?? 0}`
    : "";
  if (!place && typeof known?.stack === "string") {
    place = /([^\s/()]+:\d+)(?::\d+)?\)?\s*$/m.exec(
      known.stack.split("\n").find((row) => /:\d+/.test(row)) ?? "",
    )?.[1] ?? "";
  }
  return place;
}
