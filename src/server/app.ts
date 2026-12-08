import { readFile } from "node:fs/promises";
import { env } from "node:process";
import { objectBody as body } from "./http.ts";
import QRCode from "qrcode-svg";
import { type AdminApi, createAdminApi } from "./admin-api.ts";
import { serveAdminPage } from "./admin-page.ts";
import { type Builds, openBuilds } from "./builds.ts";
import { shellRoot } from "./files.ts";
import { type Media, openMedia } from "./media.ts";
import {
  createSessionRoutes,
  type SessionRoutesOptions,
} from "./session-routes.ts";
import { openStore } from "./store.ts";
import { openXirsys } from "./signaling.ts";
// The initial loading page needs icons before a build or its CDN base is known.
const SHELL_ICONS: Record<string, string> = {
  "/favicon.ico": "public/assets/icon-32.png",
  "/assets/icon-32.png": "public/assets/icon-32.png",
  "/assets/icon-192.png": "public/assets/icon-192.png",
  "/assets/apple-touch-icon.png": "public/assets/apple-touch-icon.png",
};
const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".json": "application/json; charset=utf-8",
};
function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/** The most named numbers one telemetry event may carry in `metrics`. */
export const TELEMETRY_METRICS = 24;

/**
 * Named numbers a client adds without a shell deploy: up to `TELEMETRY_METRICS`
 * short alphanumeric keys with finite values, rounded to two places. Anything
 * else is dropped.
 */
export function telemetryMetrics(value: unknown): Record<string, number> {
  const metrics: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return metrics;
  }
  let kept = 0;
  for (const [name, number] of Object.entries(value)) {
    if (kept >= TELEMETRY_METRICS) break;
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,31}$/.test(name)) continue;
    if (typeof number !== "number" || !Number.isFinite(number)) continue;
    metrics[name] = Math.round(number * 100) / 100;
    kept++;
  }
  return metrics;
}

/**
 * A short error detail, such as `TypeError: x is null at render.js:120:7`. A URL
 * keeps only its file name and position, so no query string (a signed link, a
 * session) reaches the log. Control characters go, and it is cut to 160.
 */
export function telemetryDetail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value
    .replace(
      /[a-z][a-z0-9+.-]*:\/\/[^\s)]*/gi,
      (url) => {
        const path = url.split(/[?#]/)[0];
        const file = path.slice(path.lastIndexOf("/") + 1);
        const position = url.match(/(:\d+){1,2}$/)?.[0] ?? "";
        return file.replace(/(:\d+){1,2}$/, "") + position;
      },
    )
    .split("")
    .map((char) => char.charCodeAt(0) < 32 || char === "\x7f" ? " " : char)
    .join("")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 160);
  return text || null;
}

async function file(path: string): Promise<Response> {
  const extension = path.slice(path.lastIndexOf("."));
  const mime = CONTENT_TYPES[extension];
  if (!mime || path.includes("..") || path.includes("\\")) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const bytes = new Uint8Array(await readFile(new URL(path, shellRoot)));
    return new Response(bytes, {
      headers: {
        "content-type": mime,
        "cache-control": extension !== ".png"
          ? "no-cache"
          : "public, max-age=3600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

/**
 * The address a QR code opens. A build under a base path sends its own join
 * link; accept it only when it is on this request's own origin and ends in this
 * session's join path, so the endpoint cannot encode arbitrary URLs.
 */
export function joinLink(
  request: Request,
  session: string,
  requested: string | null,
): string {
  if (requested) {
    try {
      const link = new URL(requested);
      if (
        link.origin === new URL(request.url).origin &&
        /^\/(?:[a-zA-Z0-9._~-]+\/)*join\/[a-zA-Z0-9_-]{8,80}$/
          .test(link.pathname) &&
        link.pathname.endsWith(`/join/${session}`)
      ) {
        return `${link.origin}${link.pathname}`;
      }
    } catch {
      // Fall through to this server's own join link.
    }
  }
  return new URL(`/join/${session}`, request.url).href;
}

export function createApp(
  builds: Builds = openBuilds(openStore()),
  admin: AdminApi = createAdminApi({
    store: builds.store,
    builds,
    ownerToken: env.OD_OWNER_TOKEN,
  }),
  options: SessionRoutesOptions = {},
  media: Media = openMedia(),
): (
  request: Request,
  info?: { remoteAddr?: { hostname?: string } },
) => Promise<Response> {
  const sessions = createSessionRoutes({ store: builds.store, ...options });
  const number = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.round(value * 100) / 100
      : null;
  const nonNegative = (value: unknown) => {
    const rounded = number(value);
    return rounded !== null && rounded >= 0 ? rounded : null;
  };
  const count = (value: unknown) => {
    const rounded = nonNegative(value);
    return rounded === null ? null : Math.round(rounded);
  };

  function safeTelemetry(
    data: Record<string, unknown>,
    kind: string,
    session: string,
  ) {
    return {
      event: "open-dwarf-client",
      at: new Date().toISOString(),
      kind,
      session,
      participant: typeof data.participant === "string" &&
          /^(self|peer-[a-f0-9-]{36})$/.test(data.participant)
        ? data.participant
        : "unknown",
      role: data.role === "host" ? "host" as const : "guest" as const,
      test: data.test === true,
      route: typeof data.route === "string" &&
          /^(host|srflx|relay|prflx|\?|none|connecting)(\/(host|srflx|relay|prflx|\?))?$/
            .test(data.route)
        ? data.route
        : "unknown",
      status: typeof data.status === "string" &&
          /^[a-z-]{1,32}$/.test(data.status)
        ? data.status
        : "unknown",
      players: number(data.players),
      frameMeanMs: number(data.frameMeanMs),
      frameMaxMs: number(data.frameMaxMs),
      rttMs: number(data.rttMs),
      bytesSent: number(data.bytesSent),
      queuedBytes: number(data.queuedBytes),
      commit: typeof data.commit === "string" &&
          /^[a-f0-9]{7,40}$/.test(data.commit)
        ? data.commit
        : null,
      detail: telemetryDetail(data.detail),
      metrics: telemetryMetrics(data.metrics),
    };
  }

  async function receiveTelemetry(request: Request): Promise<Response> {
    if (Number(request.headers.get("content-length") ?? 0) > 4096) {
      return json({ error: "telemetry too large" }, 413);
    }
    const data = await body(request);
    const kind = data.kind;
    if (
      typeof kind !== "string" ||
      !["summary", "connection", "error", "spike"].includes(kind) ||
      typeof data.session !== "string" ||
      !/^[a-zA-Z0-9_-]{8,80}$/.test(data.session)
    ) return json({ error: "invalid telemetry" }, 400);
    const safe = safeTelemetry(data, kind, data.session);
    console.log(JSON.stringify(safe));
    // Only a summary is kept, and for 30 days; connection, error and spike events, and every
    // commit, detail and metric, stay in the log.
    if (kind === "summary") {
      try {
        await builds.store.recordTelemetry({
          session: safe.session,
          route: safe.route,
          role: safe.role,
          players: count(data.players),
          frameMeanMs: nonNegative(data.frameMeanMs),
          frameMaxMs: nonNegative(data.frameMaxMs),
          rttMs: nonNegative(data.rttMs),
          bytes: count(data.bytesSent),
          test: safe.test,
        });
      } catch (error) {
        console.error("Could not store telemetry", error);
        return json({ error: "the shell could not store telemetry" }, 502);
      }
    }
    return json({ ok: true });
  }

  async function getPage(request: Request, url: URL): Promise<Response | null> {
    const icon = SHELL_ICONS[url.pathname];
    if (request.method === "GET" && icon) return file(icon);
    // Service worker loaders (ADR 0007): the local build's, then every remote build's.
    if (
      builds.local && request.method === "GET" &&
      (url.pathname === "/sw.js" || url.pathname === "/b/local/sw.js")
    ) {
      return new Response('importScripts("/js/sw-main.js"); // build local\n', {
        headers: {
          "content-type": "text/javascript; charset=utf-8",
          "cache-control": "no-cache",
        },
      });
    }
    if (request.method === "GET") {
      const worker = await builds.worker(url.pathname);
      if (worker) return worker;
    }
    // Build pages: `/b/<name>/...`, and main at the root pages.
    if (builds.handles(url.pathname) && request.method === "GET") {
      if (url.searchParams.get("__od_page") !== "1") {
        const loading = await builds.loading(url.pathname);
        if (loading) return loading;
      }
      return builds.serve(url.pathname);
    }
    if (request.method === "GET") {
      const page = await serveAdminPage(url.pathname);
      if (page) return page;
    }
    return null;
  }

  function localAsset(path: string): Promise<Response> | null {
    // Only the local build's files come from disk; other builds load from jsDelivr.
    if (builds.local) {
      if (
        path.startsWith("/assets/") || path.startsWith("/css/") ||
        path.startsWith("/js/")
      ) {
        return file(`public${path}`);
      }
      if (path.startsWith("/src/client/") || path.startsWith("/src/shared/")) {
        return file(path.slice(1));
      }
    }
    return null;
  }

  return async (request, info) => {
    const url = new URL(request.url);
    // `/api/v1/*` is the client's API; the unversioned paths stay as aliases.
    const path = url.pathname.replace(/^\/api\/v1\//, "/api/");
    const mediaResponse = await media.handle(request, url.pathname);
    if (mediaResponse) return mediaResponse;
    const page = await getPage(request, url);
    if (page) return page;
    const owner = await admin.handle(request);
    if (owner) return owner;
    const qrPath = /^\/api\/qr\/([a-zA-Z0-9_-]{8,80})$/.exec(path);
    if (qrPath && request.method === "GET") {
      const link = joinLink(request, qrPath[1], url.searchParams.get("link"));
      const svg = new QRCode({
        content: link,
        width: 384,
        height: 384,
        ecl: "M",
        join: true,
      }).svg();
      return new Response(svg, {
        headers: {
          "content-type": "image/svg+xml; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    if (path === "/api/telemetry" && request.method === "POST") {
      return receiveTelemetry(request);
    }
    const sessionResponse = await sessions.handle(request, path, info);
    if (sessionResponse) return sessionResponse;
    if (request.method !== "GET") {
      return new Response("Method not allowed", { status: 405 });
    }
    const asset = localAsset(path);
    if (asset) return asset;
    return new Response("Not found", { status: 404 });
  };
}

/** Open the hosted shell with persistent sessions and Xirsys signaling. */
export function createHostedApp(): ReturnType<typeof createApp> {
  const store = openStore({ requireTurso: true });
  const provider = openXirsys();
  if (!provider) {
    throw new Error(
      "Hosted signaling requires XIRSYS_IDENT, XIRSYS_SECRET, and XIRSYS_CHANNEL",
    );
  }
  return createApp(openBuilds(store, false), undefined, { provider });
}
