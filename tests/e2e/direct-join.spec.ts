import { openWorld, readWorld } from "./world.ts";
import process from "node:process";
import type { Route } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { clickUi, hasUi, qrUrl, ready, uiRect, uiState } from "./ui.ts";
test("the host opens the small join QR from the QR button", async ({ page }) => {
  const registration = Promise.withResolvers<Route>();
  await page.route(
    "**/api/v1/sessions",
    (route) => registration.resolve(route),
    { times: 1 },
  );
  await openWorld(page, "/?harness=1&tools=1");
  await ready(page);
  await expect.poll(() => hasUi(page, "panel:join")).toBe(false);
  await clickUi(page, "btn:qr");
  await expect.poll(() => hasUi(page, "panel:join")).toBe(true);
  // A ready QR texture can point to a world the server has yet to register.
  await expect.poll(async () => (await uiState(page)).qrReady).toBe(true);
  await expect.poll(() => hasUi(page, "image:qr")).toBe(false);
  await (await registration.promise).continue();
  await expect.poll(() => hasUi(page, "image:qr")).toBe(true);
  await evidenceShot(page, "join-qr-popover");
  const box = await uiRect(page, "image:qr");
  expect(box.w).toBeLessThanOrEqual(168);
  expect(box.w).toBeGreaterThanOrEqual(120);
  await clickUi(page, "btn:qr");
  await expect.poll(() => hasUi(page, "panel:join")).toBe(false);
  await page.keyboard.press("q");
  await expect.poll(() => hasUi(page, "panel:join")).toBe(false);
  await expect.poll(() => hasUi(page, "panel:menu")).toBe(true);
});
test("a phone link joins the expanded authored world directly", {
  tag: "@smoke",
}, async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
    await openWorld(host, "/?harness=1&world=32");
    await ready(host);
    const session = await readWorld(host, (__world) => __world.scene.sessionId);
    expect(await qrUrl(host)).toMatch(
      new RegExp(
        `^http://127\\.0\\.0\\.1:${
          process.env.PORT ?? "8000"
        }/api/v1/qr/${session}\\?link=${
          encodeURIComponent(
            `http://127.0.0.1:${process.env.PORT ?? "8000"}/join/${session}`,
          )
        }$`,
      ),
    );
    await openWorld(guest, `/join/${session}?harness=1`);
    await ready(guest);
    await expect.poll(() =>
      readWorld(guest, (__world) => {
        const scene = __world.scene;
        return {
          id: scene.localId,
          chunks: [...scene.world.chunks.keys()].sort(),
        };
      })
    ).toMatchObject({
      id: expect.stringMatching(/^peer-/),
      chunks: expect.arrayContaining(["0,0"]),
    });
  } finally {
    await Promise.all([host.close(), guest.close()]);
  }
});

test("a disconnected guest waits for confirmation before offering a new world", async ({ page, context }) => {
  const host = await context.newPage();
  await openWorld(host, "/?harness=1");
  await ready(host);
  const session = await readWorld(host, (world) => world.scene.sessionId);
  await openWorld(page, `/join/${session}?harness=1`);
  await ready(page);
  await expect.poll(() => readWorld(page, (world) => world.scene.localId))
    .toMatch(/^peer-/);

  const joinPath = `**/api/v1/sessions/${session}/join`;
  const pending = Promise.withResolvers<Route>();
  await page.route(joinPath, (route) => pending.resolve(route));
  // Losing signaling first means the host's goodbye cannot reach this guest.
  await readWorld(page, (world) => world.dropSignaling());
  const retry = await pending.promise;
  await host.close({ runBeforeUnload: true });
  const status = page.locator("#live-status");
  await expect(status).toContainText(/reconnecting|retrying/i);
  await expect(page.getByRole("button", { name: "Start my own world" }))
    .toBeHidden();

  const confirmed = page.waitForResponse(joinPath);
  await retry.continue();
  expect((await confirmed).status()).toBe(410);
  const ended = page.getByRole("dialog", {
    name: "Visitor left. World ended.",
  });
  await expect(ended).toBeVisible();
  await expect(ended.getByRole("button", { name: "Start my own world" }))
    .toBeVisible();
  await expect(status).toContainText("Visitor left. World ended.");
});
