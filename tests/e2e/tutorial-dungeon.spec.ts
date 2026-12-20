import { evidenceShot } from "./evidence.ts";
import { expect, test } from "./fixtures.ts";
import { holdUntil, waitFor, waitFrames, waitTicks } from "./time.ts";
import { hasUi, ready, selectedSlot, shopRow, slots, tapUi } from "./ui.ts";
import { placePlayer, readWorld } from "./world.ts";
import {
  TUTORIAL_DUMMY,
  TUTORIAL_GATE,
  TUTORIAL_X,
} from "../../src/shared/tutorial-dungeon.js";
import { OPEN } from "../../src/shared/terrain.js";
import { PROTECTED_BRICK } from "../../src/shared/materials.js";
import type { Page } from "@playwright/test";

const url = "/?layout=room&harness=1";

const placeAt = (page: Page, x: number, y: number, z: number) =>
  placePlayer(page, x + TUTORIAL_X, y, z);

const gateMaterials = (page: Page) =>
  readWorld(
    page,
    ({ scene, materials }, gate) =>
      gate.map(({ x, y, z }) => materials.readTile(scene.world, x, y, z)),
    TUTORIAL_GATE,
  );

const equipped = (page: Page) =>
  readWorld(page, async ({ scene }) => {
    const { heldItem } = await import("../../src/shared/mining.js");
    return heldItem(scene.world.players[scene.localId]);
  });

async function enter(page: Page) {
  await page.goto(url);
  await ready(page);
  expect(await hasUi(page, "hotbar:0")).toBe(false);
  expect(
    await readWorld(
      page,
      ({ scene }) => Object.keys(scene.world.players).sort(),
    ),
  )
    .toEqual(["npc-ulgar", "self", "tutorial-dummy"]);
}

test("keyboard players can open the gate, climb the stairs, and sprint back down", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await enter(page);
  await evidenceShot(page, "tutorial-keyboard-arrival", false);
  await holdUntil(
    page,
    "a",
    () =>
      readWorld(page, ({ scene }) => scene.world.players[scene.localId].x < 9),
  );
  await page.keyboard.press("1");
  await waitTicks(page, 12);
  expect(await equipped(page)).toBe("pickaxe");

  await placeAt(page, 16, 6, 1);
  const zoom = () => readWorld(page, ({ scene }) => scene.zoom);
  const initialZoom = await zoom();
  await holdUntil(page, "u", async () => (await zoom()) < initialZoom * 0.9);
  await evidenceShot(page, "tutorial-zoom-bend", false);
  const zoomedOut = await zoom();
  await holdUntil(page, "o", async () => (await zoom()) > zoomedOut * 1.1);

  await placeAt(page, 20, 15, 1);
  await waitFrames(page);
  await evidenceShot(page, "tutorial-keyboard-sprint", false);
  await placeAt(page, 20, 26, 1);
  await waitFrames(page);
  await evidenceShot(page, "tutorial-keyboard-camera", false);
  await page.keyboard.press("h");
  await holdUntil(
    page,
    "l",
    () => readWorld(page, ({ scene }) => scene.cameraControl.x > 12),
  );
  await page.keyboard.press("h");
  await waitFor(
    page,
    () => readWorld(page, ({ scene }) => !scene.cameraControl.free),
  );

  expect(
    await readWorld(
      page,
      ({ scene, materials }) =>
        [16, 20, 23].every((y) =>
          materials.readTile(scene.world, 12, y, 1) !== materials.OPEN
        ),
    ),
  ).toBe(true);

  await placeAt(page, 7, 24, 1);
  await waitFrames(page);
  await evidenceShot(page, "tutorial-keyboard-combat", false);
  await evidenceShot(page, "tutorial-sealed-north-wall", false);
  await page.keyboard.press("e");
  await expect.poll(() => selectedSlot(page)).toBe("pickaxe");
  expect((await slots(page)).map((slot) => slot.kind)).toEqual([
    "pickaxe",
    "stone sword",
  ]);
  await page.keyboard.press("l");
  await expect.poll(() => selectedSlot(page)).toBe("stone sword");
  await page.keyboard.press("Space");
  await waitFor(page, async () => await equipped(page) === "stone sword");
  await expect.poll(() => hasUi(page, "panel:bag")).toBe(false);

  await placePlayer(page, TUTORIAL_DUMMY.x, TUTORIAL_DUMMY.y + 1, 1);
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        ({ scene }) =>
          scene.world.players["tutorial-dummy"].hitTick !== undefined,
      ),
    { message: "the equipped sword hits the dummy" },
  );
  expect(await gateMaterials(page)).toEqual([OPEN, OPEN, OPEN]);
  await placePlayer(page, TUTORIAL_GATE[0].x, TUTORIAL_GATE[0].y + 1, 1);
  await evidenceShot(page, "tutorial-corner-open-gate", false);
  const player = () =>
    readWorld(page, ({ scene }) => scene.world.players[scene.localId]);
  await holdUntil(page, "w", async () => (await player()).z === 2);
  await evidenceShot(page, "tutorial-first-tread", false);
  await holdUntil(
    page,
    "w",
    async () => (await player()).z === 4 && (await player()).y < 18.4,
  );
  await evidenceShot(page, "tutorial-smooth-checkpoint", false);
  await holdUntil(page, "w", async () => (await player()).y <= 13.25);
  await page.keyboard.down("i");
  await page.keyboard.down("l");
  await page.keyboard.press("Space");
  await page.keyboard.up("l");
  await page.keyboard.up("i");
  await expect.poll(() => hasUi(page, "row:talk:sell")).toBe(true);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await shopRow(page, "1:coin"))?.count).toBe(
    "0/1000",
  );
  await evidenceShot(page, "tutorial-ulgar-trade", false);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.down("Shift");
  try {
    await holdUntil(
      page,
      "s",
      async () => (await player()).z === 1 && (await player()).y > 23.1,
    );
  } finally {
    await page.keyboard.up("Shift");
  }
  expect(await equipped(page)).toBe("stone sword");
  expect(errors).toEqual([]);
});

test.describe("touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("the touch dungeon equips from the bag without a belt", async ({ page }) => {
    await enter(page);
    await evidenceShot(page, "tutorial-touch-arrival", false);
    await placeAt(page, 18, 6, 1);
    await waitFrames(page);
    await evidenceShot(page, "tutorial-touch-zoom", false);
    await placeAt(page, 20, 15, 1);
    await waitFrames(page);
    await evidenceShot(page, "tutorial-touch-sprint", false);
    await placeAt(page, 20, 26, 1);
    await waitFrames(page);
    await evidenceShot(page, "tutorial-touch-camera", false);
    await placeAt(page, 10, 24, 1);
    await waitFrames(page);
    await evidenceShot(page, "tutorial-corner-touch-combat", false);
    await tapUi(page, "btn:bag");
    expect((await slots(page)).map((slot) => slot.kind)).toEqual([
      "pickaxe",
      "stone sword",
    ]);
    await tapUi(page, "slot:stone sword");
    await expect.poll(() => selectedSlot(page)).toBe("stone sword");
    await evidenceShot(page, "tutorial-touch-inventory", false);
    await tapUi(page, "slot:stone sword");
    await waitFor(page, async () => await equipped(page) === "stone sword");
  });
});

test("a visitor receives the shared gate opening and climbs to the upper room", async ({ page: host, context }) => {
  await enter(host);
  const session = await readWorld(host, ({ scene }) => scene.sessionId);
  const guest = await context.newPage();
  await guest.goto(`/join/${session}?harness=1`);
  await ready(guest);
  const visitor = () =>
    readWorld(guest, ({ scene }) => scene.world.players[scene.localId]);
  await waitFor(
    guest,
    async () => (await visitor())?.id.startsWith("peer-") === true,
  );
  const { id, z } = await visitor();
  expect(z).toBe(1);
  expect(await hasUi(guest, "hotbar:0")).toBe(false);
  await placePlayer(host, TUTORIAL_GATE[2].x, TUTORIAL_GATE[2].y + 1, 1, id);
  await waitFor(
    guest,
    async () =>
      (await gateMaterials(guest)).every((material) =>
        material === PROTECTED_BRICK
      ),
  );

  await readWorld(host, ({ edit }, dummy) =>
    edit({
      players: [{
        id: "self",
        at: { ...dummy, x: dummy.x - 1 },
        held: "stone sword",
      }],
    }), TUTORIAL_DUMMY);
  await waitFor(
    guest,
    async () =>
      (await gateMaterials(guest)).every((material) => material === OPEN),
  );
  await holdUntil(guest, "w", async () => {
    const player = await visitor();
    return player.z === 4 && player.y < 18.5;
  });
  await evidenceShot(guest, "tutorial-visitor-upper-room", false);
});
