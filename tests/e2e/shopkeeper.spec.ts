import { facePlayer } from "./world.ts";
import { giveItems as give } from "./world.ts";
import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { type Page } from "@playwright/test";
import { evidenceShot } from "./evidence.ts";
import { holdUntil, waitFor, waitFrames, waitTicks } from "./time.ts";
import { ready, shopOpen, shopRow, tapUi, uiRect } from "./ui.ts";
// Ulgar, the shopkeeper NPC, stands at (16, 12) on level 1, in the spawn room.
const SHOP = { x: 16, y: 12, z: 1 };
const position = (page: Page) =>
  readWorld(page, (__world) => {
    const scene = __world.scene;
    return scene.world.players[scene.localId];
  });
const inventory = (page: Page) =>
  readWorld(page, (__world) => __world.scene.inventory);
const coins = async (page: Page) =>
  (await inventory(page)).find((stack) => stack.kind === "coin")?.count ?? 0;
const systemLines = (page: Page) =>
  readWorld(page, (__world) =>
    __world.scene.hearingLog.lines
      .filter((line) => line.kind === "system").map((line) => line.text));
const notice = (page: Page) =>
  readWorld(page, (__world) => __world.scene.notice?.text ?? "");
/** Wait until Ulgar has answered `count` requests this page heard: a sale is a request, so the next one waits for the answer. */
const answered = (page: Page, count: number) =>
  waitFor(
    page,
    async () =>
      (await readWorld(page, (__world) =>
        __world.scene.hearingLog.lines.filter((line) =>
          line.kind === "chat" && line.speaker === "Ulgar"
        ).length)) >= count,
    { maxTicks: 600, message: `Ulgar answered ${count}` },
  );
/** Stand the host's player still on a tile. */
const placeAt = (page: Page, x: number, y: number) =>
  readWorld(page, (__world, [px, py]) => {
    const scene = __world.scene;
    const player = scene.world.players[scene.localId];
    __world.edit({
      players: [{
        id: player.id,
        at: {
          x: px,
          y: py,
          z: player.z,
        },
      }],
    });
  }, [x, y]);
async function startHost(page: Page, query = "") {
  await openWorld(page, `/?harness=1&layout=room${query}`, { trader: true });
  await ready(page);
}
/** Wait until the local player stands still on a tile center. */
const settle = (page: Page) =>
  expect.poll(async () => (await position(page))?.move ?? null).toBeNull();
/** Hold a key until the local player satisfies the condition, then let the walk settle. */
async function walkUntil(
  page: Page,
  key: string,
  done: (p: {
    x: number;
    y: number;
    z: number;
  }) => boolean,
) {
  await holdUntil(page, key, async () => {
    const p = await position(page);
    return p !== null && done(p);
  });
  await settle(page);
}
/** The material on a tile of the host's world. */
const tileAt = (page: Page, x: number, y: number, z: number) =>
  readWorld(
    page,
    (__world, [tx, ty, tz]) =>
      __world.scene.world.chunks.get(
        `${Math.floor(tx / 16)},${Math.floor(ty / 16)}`,
      )?.[tz * 256 + (ty % 16) * 16 + (tx % 16)] ?? -1,
    [x, y, z],
  );
/** Confirm "I have ore to trade", which opens the item list inside the conversation. */
async function openItems(page: Page) {
  await page.keyboard.press("Space");
  await expect.poll(() => shopRow(page, "0:coin")).not.toBeNull();
}
/** Aim at the shopkeeper without moving the player off the test tile. */
async function interactAiming(page: Page, ...keys: string[]) {
  for (const key of keys) await page.keyboard.down(key);
  try {
    await page.keyboard.press("Space");
  } finally {
    for (const key of keys) await page.keyboard.up(key);
  }
}
/** The IJKL keys that aim from the player's tile at the shopkeeper's tile. */
async function aimAtShopkeeper(page: Page) {
  const at = (await position(page))!;
  const dx = SHOP.x - Math.round(at.x);
  const dy = SHOP.y - Math.round(at.y);
  return [
    ...(dx < 0 ? ["j"] : dx > 0 ? ["l"] : []),
    ...(dy < 0 ? ["i"] : dy > 0 ? ["k"] : []),
  ];
}
/** Hold the pickaxe action until the movement-facing wall opens. */
async function mineNorth(page: Page, tile: {
  x: number;
  y: number;
  z: number;
}) {
  await facePlayer(page, 0, -1);
  await page.keyboard.down("Space");
  try {
    await expect.poll(() => tileAt(page, tile.x, tile.y, tile.z)).toBe(1);
  } finally {
    await page.keyboard.up("Space");
  }
}
test("the host mines ore, sells it to the shopkeeper, and gets coins", async ({ page }) => {
  await startHost(page);
  await expect.poll(() => coins(page)).toBe(0);
  // Walk into the flat tunnel, then mine coal and iron ore.
  // Ulgar blocks the way north on its own column, so the route bends east first.
  await walkUntil(page, "w", (p) => p.y <= 13.2);
  await walkUntil(page, "d", (p) => p.x >= 17.8);
  await walkUntil(page, "w", (p) => p.y <= 12.1);
  await walkUntil(page, "d", (p) => p.z === 1 && p.x >= 21.2);
  await placeAt(page, 22, 12); // the coal is one tile north of tile 22
  await waitFrames(page, 2);
  await mineNorth(page, { x: 22, y: 11, z: 1 });
  await holdUntil(
    page,
    "w",
    async () => (await inventory(page)).some((stack) => stack.kind === "coal"),
  );
  await placeAt(page, 25, 12); // the iron ore is one tile north of tile 25
  await waitFrames(page, 2);
  await mineNorth(page, { x: 25, y: 11, z: 1 });
  await holdUntil(
    page,
    "w",
    async () =>
      (await inventory(page)).some((stack) => stack.kind === "iron ore"),
  );
  expect(await coins(page)).toBe(0);
  // Step back from the ore pocket into the middle of the tunnel before turning west.
  await walkUntil(page, "s", (p) => p.y >= 11.9);
  await walkUntil(page, "a", (p) => p.z === 1 && p.x <= 17.2);
  await placeAt(page, 17, 13);
  await interactAiming(page, ...(await aimAtShopkeeper(page)));
  await expect.poll(() => shopOpen(page)).toBe(true);
  await openItems(page);
  expect((await shopRow(page, "1:coin"))?.count).toBe("0/1000");
  expect((await shopRow(page, "0:iron ore"))?.price).toBe("3c");
  await evidenceShot(page, "shop-open");
  await page.keyboard.press("k");
  await page.keyboard.press("k");
  await page.keyboard.press("Shift+Space");
  await page.keyboard.press("i");
  await page.keyboard.press("i");
  await page.keyboard.press("i");
  await page.keyboard.press("Space");
  await expect.poll(() => coins(page)).toBe(3);
  expect(await systemLines(page)).toContain("Traded 1 iron ore for 3 coins");
  await answered(page, 1);
  await evidenceShot(page, "shop-sold-iron");
  await page.keyboard.press("k");
  await page.keyboard.press("k");
  await page.keyboard.press("Shift+Space");
  await page.keyboard.press("i");
  await page.keyboard.press("i");
  await page.keyboard.press("Space");
  await expect.poll(() => coins(page)).toBe(4);
  await evidenceShot(page, "shop-score");
  await page.keyboard.press("Escape");
  await expect.poll(() => shopRow(page, "0:coin")).toBeNull();
  await expect.poll(() => shopOpen(page)).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(() => shopOpen(page)).toBe(false);
});
test("a guest sells through the host, and the host rejects what it does not hold", async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  try {
    await startHost(host);
    const session = await readWorld(host, (__world) => __world.scene.sessionId);
    await openWorld(guest, `/join/${session}?harness=1&layout=room`);
    await ready(guest);
    await expect.poll(async () => (await position(guest))?.z).toBe(1);
    const id = await readWorld(guest, (__world) => __world.scene.localId);
    await give(host, "coal", 3, id);
    await give(host, "stone", 2, id);
    await expect.poll(async () => (await inventory(guest)).length).toBe(4);
    // Far from the shopkeeper the host refuses.
    await readWorld(guest, (__world) =>
      __world.send({
        type: "talk",
        npc: "npc-ulgar",
        choice: "sale",
        sale: { kind: "coal" },
      }));
    await expect.poll(() => notice(guest)).toContain("too far");
    // Walk up to Ulgar: the way north on its column is blocked.
    await walkUntil(guest, "w", (p) => p.y <= 13.2);
    await walkUntil(guest, "d", (p) => p.x >= 15.8);
    await guest.keyboard.down("w");
    await waitTicks(guest, 20);
    await guest.keyboard.up("w");
    await settle(guest);
    expect((await position(guest))!.y).toBeGreaterThan(SHOP.y + 0.5);
    // A request for stone, or for something Ulgar does not know, changes nothing.
    for (const kind of ["stone", "nope"]) {
      await readWorld(
        guest,
        (__world, sale) =>
          __world.send({
            type: "talk",
            npc: "npc-ulgar",
            choice: "sale",
            sale,
          }),
        { kind },
      );
    }
    await expect.poll(() => notice(guest)).toContain("does not buy");
    // Give any coins time to arrive, to prove none do.
    await waitTicks(guest, 8);
    expect(await coins(guest)).toBe(0);
    expect(await inventory(guest)).toContainEqual({ kind: "coal", count: 3 });
    // Aim at the shopkeeper from wherever the guest stands.
    await interactAiming(guest, ...(await aimAtShopkeeper(guest)));
    await expect.poll(() => shopOpen(guest)).toBe(true);
    await openItems(guest);
    expect(await shopRow(guest, "0:stone")).toBeNull();
    await guest.keyboard.press("k");
    await guest.keyboard.press("Shift+Space");
    await guest.keyboard.press("i");
    await guest.keyboard.press("i");
    await guest.keyboard.press("Space");
    await expect.poll(() => coins(guest)).toBe(3);
    expect(await systemLines(guest)).toContain("Traded 3 coal for 3 coins");
    expect(await systemLines(host)).not.toContain("Traded 3 coal for 3 coins");
    await evidenceShot(guest, "shop-guest");
  } finally {
    await Promise.all([host.close(), guest.close()]);
  }
});
test("the shop works by touch on a phone", async ({ browser }) => {
  const context = await browser.newContext({
    recordVideo: process.env.EVIDENCE
      ? { dir: test.info().outputPath("phone") }
      : undefined,
    viewport: { width: 390, height: 780 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const phone = await context.newPage();
  try {
    await startHost(phone);
    await give(phone, "gold ore", 9999);
    await give(phone, "lapis", 1);
    await give(phone, "stone", 5);
    // From the tile south of Ulgar, with the aim held north, interact opens the shop.
    await placeAt(phone, SHOP.x, SHOP.y + 1);
    await waitFrames(phone, 2);
    await facePlayer(phone, 0, -1);
    await tapUi(phone, "btn:interact");
    await phone.keyboard.up("i");
    await expect.poll(() => shopOpen(phone)).toBe(true);
    await tapUi(phone, "row:talk:sell");
    await expect.poll(() => shopRow(phone, "1:coin")).not.toBeNull();
    expect(await shopRow(phone, "0:stone")).toBeNull();
    const panel = await uiRect(phone, "panel:shop");
    const stick = await uiRect(phone, "stick:move");
    expect(panel.y + panel.h).toBeLessThanOrEqual(stick.y);
    await evidenceShot(phone, "shop-phone");
    await tapUi(phone, "row:0:gold ore");
    expect(await coins(phone)).toBe(0);
    await tapUi(phone, "btn:trade-more");
    expect((await shopRow(phone, "0:gold ore"))?.count).toBe("1/9999");
    await tapUi(phone, "btn:trade-offer");
    await expect.poll(() => coins(phone)).toBe(8);
    await evidenceShot(phone, "shop-phone-sold");
    await tapUi(phone, "btn:shop-close");
    await expect.poll(() => shopRow(phone, "0:coin")).toBeNull();
    await tapUi(phone, "btn:shop-close");
    await expect.poll(() => shopOpen(phone)).toBe(false);
  } finally {
    await context.close();
  }
});
test("a gamepad moves the selection and sells", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      connected: true,
      id: "Test Switch controller",
      index: 0,
      mapping: "standard",
    };
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
    (globalThis as unknown as {
      __pad: typeof pad;
    }).__pad = pad;
  });
  await startHost(page, "&gamepad-debug=1");
  await give(page, "coal", 2);
  await give(page, "diamond", 1);
  await placeAt(page, SHOP.x, SHOP.y + 1);
  await waitFrames(page, 2);
  // The frame loop reads the pad once per frame, and a held D-pad repeats after
  // a wall-clock delay. So the button is down for exactly one game frame: the
  // game's frame callback runs before the one that lets go, which was queued
  // after it.
  const press = (button: number) =>
    page.evaluate((b) =>
      new Promise<void>((resolve) => {
        const pad = (globalThis as unknown as {
          __pad: {
            buttons: {
              pressed: boolean;
            }[];
          };
        }).__pad;
        pad.buttons[b].pressed = true;
        requestAnimationFrame(() => {
          pad.buttons[b].pressed = false;
          requestAnimationFrame(() => resolve());
        });
      }), button);
  await facePlayer(page, 0, -1);
  // ZR interacts with the movement-facing tile.
  await page.evaluate(() => {
    (globalThis as unknown as { __pad: { axes: number[] } }).__pad.axes[3] = -1;
  });
  await press(7); // ZR interact opens the shop
  await page.evaluate(() => {
    (globalThis as unknown as { __pad: { axes: number[] } }).__pad.axes[3] = 0;
  });
  await expect.poll(() => shopOpen(page)).toBe(true);
  await press(7); // ZR says "I have ore to trade" and opens the item list
  await expect.poll(async () => (await shopRow(page, "0:coin"))?.selected).toBe(
    true,
  );
  await press(13); // D-pad down
  await expect.poll(async () => (await shopRow(page, "0:coal"))?.selected).toBe(
    true,
  );
  // The look stick moves the selection too.
  await page.evaluate(() => {
    (globalThis as unknown as {
      __pad: {
        axes: number[];
      };
    }).__pad.axes[3] = 1;
  });
  await expect.poll(async () => (await shopRow(page, "0:diamond"))?.selected)
    .toBe(true);
  await page.evaluate(() => {
    (globalThis as unknown as {
      __pad: {
        axes: number[];
      };
    }).__pad.axes[3] = 0;
  });
  await press(7); // Edit the diamond quantity.
  await press(15);
  await press(7); // Finish editing.
  await press(12);
  await press(12);
  await press(12);
  await press(7); // Submit the focused Offer Trade button.
  await expect.poll(() => coins(page)).toBe(20);
  await press(3); // X closes
  await expect.poll(() => shopOpen(page)).toBe(false);
});
test("Ulgar stands in the spawn room as a named NPC with a gold tint", async ({ page }) => {
  await startHost(page);
  await placeAt(page, SHOP.x, SHOP.y + 3);
  await waitFrames(page, 3);
  const ulgar = await readWorld(
    page,
    (__world) => __world.scene.world.players["npc-ulgar"],
  );
  expect(ulgar).toMatchObject({
    name: "Ulgar",
    npc: true,
    role: "trader",
    x: SHOP.x,
    y: SHOP.y,
    z: SHOP.z,
  });
  await evidenceShot(page, "ulgar-spawn-room");
});
