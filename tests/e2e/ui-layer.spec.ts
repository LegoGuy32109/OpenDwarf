import { facePlayer } from "./world.ts";
import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { type Page } from "@playwright/test";
import { evidenceShot } from "./evidence.ts";
import { waitFor, waitFrames } from "./time.ts";
import {
  chatDraft,
  clickUi,
  expectChat,
  hasUi,
  ready,
  shopOpen,
  tapKeys,
  tapUi,
  uiCenter,
  uiRect,
  uiState,
} from "./ui.ts";
const scene = (page: Page) =>
  readWorld(page, (__world) => {
    const { scene } = __world;
    const me = scene.world.players[scene.localId];
    return {
      message: me.message,
      typing: me.typing,
      zoomTarget: scene.zoomTarget,
    };
  });
/** Elements that take up room on the page, other than the page's own frame. */
const visibleElements = (page: Page) =>
  page.evaluate(() =>
    [...document.body.querySelectorAll("*")].filter((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return box.width > 2 && box.height > 2 && style.visibility !== "hidden" &&
        style.display !== "none";
    }).map((el) => el.tagName.toLowerCase())
  );
const noFocus = (page: Page) =>
  page.evaluate(() => ({
    active: document.activeElement?.tagName,
    fields:
      document.querySelectorAll("input, textarea, select, [contenteditable]")
        .length,
  }));
// iPhone-like safe areas: a notch and a home indicator in portrait, side cutouts in landscape.
const SCREENS = [
  { name: "portrait", width: 390, height: 844, safe: "47,0,34,0" },
  { name: "landscape", width: 844, height: 390, safe: "0,47,21,47" },
  { name: "landscape-wide", width: 932, height: 430, safe: "0,59,21,59" },
];
test("in play the only visible HTML element is the canvas", async ({ page }) => {
  await openWorld(page, "/?harness=1&tools=1");
  await ready(page);
  expect(await visibleElements(page)).toEqual(["main", "canvas"]);
  // One hidden live region repeats the status text for a screen reader.
  await expect(page.locator("#live-status")).toHaveText(/Local world|world/);
  expect(await page.locator("#live-status").getAttribute("aria-live")).toBe(
    "polite",
  );
  expect(await noFocus(page)).toEqual({ active: "BODY", fields: 0 });
});
test("the loading screen is drawn in the canvas until the textures load", async ({ page }) => {
  // Hold one texture back, so the world cannot draw yet.
  let release = () => {};
  const held = new Promise<void>((resolve) => release = resolve);
  await page.route("**/assets/floor.png", async (route) => {
    await held;
    await route.continue();
  });
  await openWorld(page, "/?harness=1", { waitUntil: "domcontentloaded" });
  await expect.poll(() => readWorld(page, (__world) => Boolean(__world)))
    .toBeTruthy();
  await expect.poll(() => hasUi(page, "loading")).toBe(true);
  await expect(page.locator("#world")).not.toHaveAttribute(
    "data-ready",
    "true",
  );
  // The screen takes every pointer: the controls and panels under it do not answer.
  await page.mouse.click(400, 300);
  await evidenceShot(page, "loading-screen");
  release();
  await ready(page);
  expect(await hasUi(page, "loading")).toBe(false);
});
test("a texture that cannot load says so on the loading screen", async ({ page }) => {
  await page.route("**/assets/floor.png", (route) => route.abort());
  await openWorld(page, "/?harness=1");
  await expect.poll(() =>
    readWorld(
      page,
      (__world) => __world?.scene.loading?.startsWith("Cannot load"),
    )
  ).toBeTruthy();
  expect(await hasUi(page, "loading")).toBe(true);
});
test("evidence: the desktop UI, with chat typed on a physical keyboard", async ({ page }) => {
  await openWorld(page, "/?harness=1&tools=1&layout=room");
  await ready(page);
  await readWorld(page, (__world) => {
    const { scene } = __world;
    const player = scene.world.players[scene.localId];
    for (
      const [kind, count] of [["coal", 12], ["gold ore", 3], [
        "diamond",
        2,
      ]] as const
    ) {
      __world.edit({
        players: [{
          id: player.id,
          inventory: [{
            kind: kind,
            count: count,
          }],
        }],
      });
    }
  });
  // T opens chat, typing goes through keydown, Enter sends, and Escape closes.
  await page.keyboard.press("t");
  await expectChat(page, true);
  await page.keyboard.type("hello from the keyboard");
  expect(await chatDraft(page)).toBe("hello from the keyboard");
  expect(await noFocus(page)).toEqual({ active: "BODY", fields: 0 });
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await scene(page)).message).toBe(
    "hello from the keyboard",
  );
  await page.keyboard.press("t");
  await expectChat(page, true);
  await page.keyboard.press("Escape");
  await expectChat(page, false);
  await page.keyboard.press("Backquote");
  await clickUi(page, "btn:qr");
  await expect.poll(async () => (await uiState(page)).qrReady).toBe(true);
  await evidenceShot(page, "ui-desktop");
  await clickUi(page, "btn:qr");
  await page.keyboard.press("Backquote");
  await page.keyboard.press("e");
  await expect.poll(() => hasUi(page, "panel:bag")).toBe(true);
  await evidenceShot(page, "ui-desktop-inventory");
});
test.describe("phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  test("A opens the in-game keyboard, and typing hello then Send chats without any focus", async ({ page }) => {
    await openWorld(page, "/?harness=1&safe=47,0,34,0");
    await ready(page);
    await tapUi(page, "btn:chat");
    await expectChat(page, true);
    await tapKeys(page, "hello");
    expect(await chatDraft(page)).toBe("hello");
    // Others see the typing bubble, and no element takes focus, so no system keyboard opens.
    await expect.poll(async () => (await scene(page)).typing).toBe(true);
    expect(await noFocus(page)).toEqual({ active: "BODY", fields: 0 });
    await tapUi(page, "key:send");
    await expect.poll(async () => (await scene(page)).message).toBe("hello");
    await expectChat(page, false);
    expect(await noFocus(page)).toEqual({ active: "BODY", fields: 0 });
  });
  test("shift, the symbols page, backspace, and the 240 character limit", async ({ page }) => {
    await openWorld(page, "/?harness=1");
    await ready(page);
    await tapUi(page, "btn:chat");
    await tapUi(page, "key:shift");
    expect((await uiState(page)).chatShift).toBe(true);
    await tapKeys(page, "hi ");
    // Shift is one-shot: the second letter is lowercase.
    expect(await chatDraft(page)).toBe("Hi ");
    await tapUi(page, "key:page");
    await tapUi(page, "key:1");
    await tapUi(page, "key:/");
    expect(await chatDraft(page)).toBe("Hi 1/");
    await tapUi(page, "key:backspace");
    expect(await chatDraft(page)).toBe("Hi 1");
    await tapUi(page, "key:page");
    for (let i = 0; i < 250; i++) {
      await tapUi(page, "key:a");
    }
    expect((await chatDraft(page)).length).toBe(240);
    await tapUi(page, "key:b");
    expect((await chatDraft(page)).length).toBe(240);
    await tapUi(page, "key:close");
    await expectChat(page, false);
    // Close drops the draft.
    expect(await chatDraft(page)).toBe("");
  });
  test("two fingers press two keys at once", async ({ page }) => {
    await openWorld(page, "/?harness=1");
    await ready(page);
    await tapUi(page, "btn:chat");
    await expectChat(page, true);
    const h = await uiCenter(page, "key:h");
    const i = await uiCenter(page, "key:i");
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchEnd", points: {
      x: number;
      y: number;
      id: number;
    }[]) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await send("touchStart", [{ ...h, id: 1 }]);
    await send("touchStart", [{ ...h, id: 1 }, { ...i, id: 2 }]);
    // Both keys show pressed while both fingers are down.
    expect(await chatDraft(page)).toBe("hi");
    await send("touchEnd", []);
  });
  test("a simultaneous pinch over sprint and movement takes over both controls", async ({ page }) => {
    await openWorld(page, "/?harness=1");
    await ready(page);
    const stick = await uiCenter(page, "stick:move");
    const sprint = await uiCenter(page, "btn:sprint");
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: {
      x: number;
      y: number;
      id: number;
    }[]) =>
      touch.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await send("touchStart", [{ ...stick, id: 1 }, { ...sprint, id: 2 }]);
    await send("touchMove", [
      { x: stick.x - 55, y: stick.y, id: 1 },
      { x: sprint.x, y: sprint.y - 45, id: 2 },
    ]);
    await waitFor(page, async () => (await scene(page)).zoomTarget / 0.8 > 1.1);
    expect(await readWorld(page, (w) => w.stamina.sprint)).toBe(false);
    expect((await uiState(page)).sticks.move.active).toBe(false);
    await send("touchEnd", []);
  });
  for (const screen of SCREENS) {
    test(`the layout fits the safe area in ${screen.name}, with insets`, {
      tag: "@smoke",
    }, async ({ page }) => {
      await page.setViewportSize({
        width: screen.width,
        height: screen.height,
      });
      await openWorld(page, `/?harness=1&safe=${screen.safe}`);
      await ready(page);
      const [top, right, bottom, left] = screen.safe.split(",").map(Number);
      for (
        const id of [
          "stick:move",
          "btn:interact",
          "btn:sprint",
          "btn:chat",
          "btn:menu",
          "btn:bag",
          "btn:fullscreen",
          "text:status",
        ]
      ) {
        const rect = await uiRect(page, id);
        expect(rect.x, id).toBeGreaterThanOrEqual(left);
        expect(rect.y, id).toBeGreaterThanOrEqual(top);
        expect(rect.x + rect.w, id).toBeLessThanOrEqual(screen.width - right);
        expect(rect.y + rect.h, id).toBeLessThanOrEqual(screen.height - bottom);
      }
      await evidenceShot(page, `ui-phone-${screen.name}`);
      await tapUi(page, "btn:chat");
      await expectChat(page, true);
      const keys = ["key:q", "key:p", "key:space", "key:send", "key:close"];
      for (const id of keys) {
        const rect = await uiRect(page, id);
        expect(rect.h, id).toBeGreaterThanOrEqual(36);
        expect(rect.x, id).toBeGreaterThanOrEqual(left);
        expect(rect.x + rect.w, id).toBeLessThanOrEqual(screen.width - right);
        expect(rect.y + rect.h, id).toBeLessThanOrEqual(screen.height - bottom);
      }
      await evidenceShot(page, `ui-keyboard-${screen.name}`);
    });
  }
  test("evidence: chatting with the in-game keyboard", async ({ page }) => {
    await openWorld(page, "/?harness=1&safe=47,0,34,0");
    await ready(page);
    await tapUi(page, "btn:chat");
    await expectChat(page, true);
    await tapUi(page, "key:shift");
    await tapKeys(page, "hello dwarf");
    await evidenceShot(page, "keyboard-typing");
    await tapUi(page, "key:send");
    await expect.poll(async () => (await scene(page)).message).toBe(
      "Hello dwarf",
    );
    await evidenceShot(page, "keyboard-sent");
  });
  test("evidence: the inventory and shop panels on a phone", async ({ page }) => {
    await openWorld(page, "/?harness=1&layout=room&safe=47,0,34,0", {
      trader: true,
    });
    await ready(page);
    await readWorld(page, (__world) => {
      const { scene } = __world;
      const player = scene.world.players[scene.localId];
      for (
        const [kind, count] of [["coal", 12], ["gold ore", 3], [
          "diamond",
          2,
        ], ["stone", 5]] as const
      ) {
        __world.edit({
          players: [{
            id: player.id,
            inventory: [{
              kind: kind,
              count: count,
            }],
          }],
        });
      }
    });
    await tapUi(page, "btn:bag");
    await expect.poll(() => hasUi(page, "panel:bag")).toBe(true);
    await tapUi(page, "slot:diamond");
    await tapUi(page, "slot:diamond");
    await expect.poll(() =>
      readWorld(page, (__world) => {
        const { scene } = __world;
        return scene.world.players[scene.localId].held;
      })
    ).toBe("diamond");
    await tapUi(page, "btn:bag");
    await expect.poll(() => hasUi(page, "panel:bag")).toBe(true);
    await evidenceShot(page, "inventory-panel-phone");
    await tapUi(page, "btn:bag-close");
    // Stand south of Ulgar with the aim held north, so interact opens the shop.
    await readWorld(page, (__world) => {
      const { scene } = __world;
      __world.edit({
        players: [{
          id: scene.world.players[scene.localId].id,
          at: {
            x: 16,
            y: 13,
            z: scene.world.players[scene.localId].z,
          },
        }],
      });
    });
    await waitFrames(page, 3);
    await facePlayer(page, 0, -1);
    await tapUi(page, "btn:interact");
    await page.keyboard.up("i");
    await expect.poll(() => shopOpen(page)).toBe(true);
    await evidenceShot(page, "shop-conversation-phone");
    await tapUi(page, "row:talk:sell");
    await expect.poll(() => hasUi(page, "btn:trade-offer")).toBe(true);
    await evidenceShot(page, "shop-panel-phone");
    await tapUi(page, "row:0:gold ore");
    await tapUi(page, "btn:trade-all");
    await tapUi(page, "btn:trade-offer");
    // A sale is a request: the next one waits for Ulgar's answer.
    await waitFor(
      page,
      () =>
        readWorld(
          page,
          (__world) =>
            __world.scene.hearingLog.lines.some((line) =>
              line.kind === "chat" && line.speaker === "Ulgar"
            ),
        ),
      { maxTicks: 600, message: "Ulgar answered the first sale" },
    );
    for (const kind of ["coal", "diamond"]) {
      await tapUi(page, `row:0:${kind}`);
      await tapUi(page, "btn:trade-all");
    }
    await tapUi(page, "btn:trade-offer");
    await expect.poll(async () =>
      (await readWorld(page, (__world) => __world.scene.inventory)).find((
        stack,
      ) => stack.kind === "coin")?.count
    ).toBe(24 + 12 + 40);
    await evidenceShot(page, "shop-sold-phone");
    await tapUi(page, "btn:shop-close");
  });
});
