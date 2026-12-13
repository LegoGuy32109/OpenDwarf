import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { evidenceShot } from "./evidence.ts";
import { proxyBuildApi, serveBuildAssets } from "./build-fixture.ts";
import { clickUi, hasUi, qrUrl, ready, uiState } from "./ui.ts";
const GAME_ORIGIN = `http://127.0.0.1:${process.env.PORT ?? "8000"}`;
/**
 * Act as the shell: serve the page at /b/test/ and under it with the build's
 * config, and pass /api/ on to the game server. Chromium blocks a page the
 * test fulfils itself from reaching loopback files, so this is a real server.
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
      if (!/^\/b\/test\/(join\/[a-zA-Z0-9_-]+)?$/.test(url.pathname)) {
        return new Response("Not found", { status: 404 });
      }
      const config = JSON.stringify({
        base: "/b/test/",
        // As the shell does: an empty api means the page's own origin, not the base's.
        api: "",
        label: "test",
        commit: "0123456",
      });
      return new Response(html.replace("__CONFIG__", config), {
        headers: { "content-type": "text/html" },
      });
    },
  });
  return { origin: `http://127.0.0.1:${server.port}`, server };
}
async function startBuild() {
  const assets = serveBuildAssets();
  const shell = await serveShell(assets.url.origin);
  return { assets, shell: shell.server, PAGE_ORIGIN: shell.origin };
}
const sceneOf = (page: import("@playwright/test").Page) =>
  readWorld(page, (__world) => __world.scene);
test(
  "a build under /b/test/ loads its files from another origin and joins by base",
  { tag: "@smoke" },
  async ({ browser }) => {
    const { assets, shell, PAGE_ORIGIN } = await startBuild();
    // A context made here gets no video from the config, so ask for one.
    const context = await browser.newContext({
      recordVideo: process.env.EVIDENCE
        ? { dir: "exports/playwright-results/base-path-join" }
        : undefined,
    });
    try {
      const host = await context.newPage();
      const pageOrigin: string[] = [];
      host.on("request", (request) => {
        const url = new URL(request.url());
        if (url.origin === PAGE_ORIGIN && !url.pathname.startsWith("/api/")) {
          pageOrigin.push(url.pathname);
        }
      });
      await openWorld(host, `${PAGE_ORIGIN}/b/test/?harness=1`);
      await ready(host);
      const { sessionId } = await sceneOf(host);
      // Only the page itself comes from the page origin; the files do not.
      expect(pageOrigin).toEqual(["/b/test/"]);
      // The join link carries the build path, and the QR code encodes it.
      const joinLink = `${PAGE_ORIGIN}/b/test/join/${sessionId}`;
      expect(await qrUrl(host)).toBe(
        `${PAGE_ORIGIN}/api/v1/qr/${sessionId}?link=${
          encodeURIComponent(joinLink)
        }`,
      );
      const qr = await host.request.get(
        `${PAGE_ORIGIN}/api/v1/qr/${sessionId}?link=${
          encodeURIComponent(joinLink)
        }`,
      );
      expect(qr.status()).toBe(200);
      const guest = await context.newPage();
      await openWorld(guest, `${joinLink}?harness=1`);
      await ready(guest);
      await expect.poll(async () => (await sceneOf(guest)).localId).toMatch(
        /^peer-/,
      );
      await expect.poll(() =>
        readWorld(
          host,
          (__world) =>
            Object.keys(__world.scene.world.players).filter((id) =>
              id.startsWith("peer-")
            ).length,
        )
      ).toBe(1);
    } finally {
      await context.close();
      await assets.stop(true);
      await shell.stop(true);
    }
  },
);
test("the build under /b/test/ shows its join QR code", async ({ browser }) => {
  const { assets, shell, PAGE_ORIGIN } = await startBuild();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  try {
    const page = await context.newPage();
    await openWorld(page, `${PAGE_ORIGIN}/b/test/?harness=1&tools=1`);
    await ready(page);
    await clickUi(page, "btn:qr");
    await expect.poll(() => hasUi(page, "panel:join")).toBe(true);
    await expect.poll(async () => (await uiState(page)).qrReady).toBe(true);
    await evidenceShot(page, "base-path-test-qr");
  } finally {
    await context.close();
    await assets.stop(true);
    await shell.stop(true);
  }
});

test("a missing invite lets the guest play their own world on the same build", async ({ page }) => {
  const { assets, shell, PAGE_ORIGIN } = await startBuild();
  try {
    const missing = crypto.randomUUID();
    const response = page.waitForResponse(`**/api/v1/sessions/${missing}/join`);
    await openWorld(page, `${PAGE_ORIGIN}/b/test/join/${missing}`);
    expect((await response).status()).toBe(404);
    const dialog = page.getByRole("dialog", {
      name: "This world could not be found.",
    });
    await expect(dialog).toBeVisible();
    await evidenceShot(page, "missing-invite-start-own-world", false);

    await dialog.getByRole("button", { name: "Start my own world" }).click();
    await expect(page).toHaveURL(`${PAGE_ORIGIN}/b/test/`);
    await ready(page);
    await page.keyboard.press("t");
    await page.keyboard.type("/nick Solo Dwarf");
    await page.keyboard.press("Enter");
    await expect(page.locator("#live-status")).toContainText(
      "Name set to Solo Dwarf",
    );
  } finally {
    await assets.stop(true);
    await shell.stop(true);
  }
});
