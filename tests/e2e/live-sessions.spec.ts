import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { evidenceShot } from "./evidence.ts";
import { proxyBuildApi, serveBuildAssets } from "./build-fixture.ts";
import { hasUi, ready } from "./ui.ts";
const GAME_ORIGIN = `http://127.0.0.1:${process.env.PORT ?? "8000"}`;
/** Two builds: the name of each is its commit. */
const ALPHA = "aaaaaaa";
const BRAVO = "bbbbbbb";
const LABELS: Record<string, string> = { [ALPHA]: "alpha", [BRAVO]: "bravo" };
/**
 * Act as the shell for two builds at /b/aaaaaaa/ and /b/bbbbbbb/: serve each
 * page with its own commit, and pass /api/ on to the game server.
 */
async function serveShell(assets: string) {
  const html = (await readFile("public/index.html", "utf8")).replace(
    '<base href="/">',
    `<base href="${assets}/">
    <script id="od-build" type="application/json">__CONFIG__</script>`,
  );
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(request) {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/")) {
        return proxyBuildApi(request, GAME_ORIGIN);
      }
      const page = /^\/b\/([0-9a-f]{7})\/(host|join\/[a-zA-Z0-9_-]+)?$/.exec(
        url.pathname,
      );
      if (!page || !LABELS[page[1]]) {
        return new Response("Not found", { status: 404 });
      }
      const config = JSON.stringify({
        base: `/b/${page[1]}/`,
        api: url.origin,
        label: LABELS[page[1]],
        commit: page[1],
      });
      return new Response(html.replace("__CONFIG__", config), {
        headers: { "content-type": "text/html" },
      });
    },
  });
  return { origin: `http://127.0.0.1:${server.port}`, server };
}
async function startBuilds() {
  const assets = serveBuildAssets();
  const shell = await serveShell(assets.url.origin);
  return { assets, shell: shell.server, origin: shell.origin };
}
const sceneOf = (page: import("@playwright/test").Page) =>
  readWorld(page, (__world) => __world.scene);
const peersOf = (page: import("@playwright/test").Page) =>
  readWorld(
    page,
    (__world) =>
      Object.keys(__world.scene.world.players).filter((id) =>
        id.startsWith("peer-")
      ).length,
  );
test("a guest opening a join link on another build lands on the host's build", async ({ browser, request }) => {
  const { assets, shell, origin } = await startBuilds();
  const context = await browser.newContext({
    recordVideo: process.env.EVIDENCE
      ? { dir: "exports/playwright-results/live-sessions-build-mismatch" }
      : undefined,
  });
  try {
    const host = await context.newPage();
    await openWorld(host, `${origin}/b/${ALPHA}/?harness=1`);
    await ready(host);
    const { sessionId } = await sceneOf(host);
    // The shell recorded the session with the host's build.
    await expect.poll(async () => {
      const live = await (await request.get(`${GAME_ORIGIN}/api/v1/sessions`))
        .json();
      return live.sessions.find((s: {
        id: string;
      }) => s.id === sessionId)
        ?.build;
    }).toEqual({ commit: ALPHA, label: "alpha", path: `/b/${ALPHA}/` });
    // The guest follows a join link that names another build.
    const guest = await context.newPage();
    await openWorld(guest, `${origin}/b/${BRAVO}/join/${sessionId}?harness=1`);
    await expect(guest).toHaveURL(
      `${origin}/b/${ALPHA}/join/${sessionId}?harness=1`,
    );
    await ready(guest);
    await expect.poll(async () => (await sceneOf(guest)).localId).toMatch(
      /^peer-/,
    );
    await expect.poll(() => peersOf(host)).toBe(1);
    await evidenceShot(guest, "live-sessions-guest-on-host-build");
  } finally {
    await context.close();
    await assets.stop(true);
    await shell.stop(true);
  }
});
test("a world is a live session until its host leaves, then it is history", async ({ browser, request }) => {
  const { assets, shell, origin } = await startBuilds();
  const context = await browser.newContext();
  try {
    const host = await context.newPage();
    await openWorld(host, `${origin}/b/${ALPHA}/?harness=1`);
    await ready(host);
    const { sessionId } = await sceneOf(host);
    const listed = async (path: string) =>
      ((await (await request.get(`${GAME_ORIGIN}/api/v1/${path}`)).json())
        .sessions as {
          id: string;
        }[]).some((s) => s.id === sessionId);
    await expect.poll(() => listed("sessions")).toBe(true);
    // The /host page lists it as a world to join.
    const lobby = await context.newPage();
    await openWorld(lobby, `${origin}/b/${BRAVO}/host?harness=1`);
    await ready(lobby);
    await expect.poll(() => hasUi(lobby, `btn:session:${sessionId}`)).toBe(
      true,
    );
    await host.close({ runBeforeUnload: true });
    await expect.poll(() => listed("sessions")).toBe(false);
    await expect.poll(() => listed("sessions/recent")).toBe(true);
  } finally {
    await context.close();
    await assets.stop(true);
    await shell.stop(true);
  }
});
