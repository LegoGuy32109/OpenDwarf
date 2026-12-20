import { facePlayer } from "./world.ts";
import { dropItems as drop } from "./world.ts";
import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { type Page } from "@playwright/test";
import { evidenceShot } from "./evidence.ts";
import { holdTicks, waitFor } from "./time.ts";
import { ready, tapUi } from "./ui.ts";
const KINDS = [
  "stone",
  "coal",
  "iron ore",
  "gold ore",
  "lapis",
  "redstone",
  "diamond",
  "emerald",
  "coin",
  "pickaxe",
];
const cells = (page: Page) =>
  readWorld(page, (__world) =>
    [...__world.ui.layout().byId.values()]
      .filter((el) => el.id.startsWith("take:")));
const selected = async (page: Page) =>
  (await cells(page)).findIndex((cell) => cell.on);
const inventory = (page: Page) =>
  readWorld(page, (__world) => __world.scene.inventory);
const menuOpen = (page: Page) =>
  readWorld(page, (__world) => __world.scene.menu);
const systemLines = (page: Page) =>
  readWorld(page, (__world) =>
    __world.scene.hearingLog.lines
      .filter((line) => line.kind === "system").map((line) => line.text));
/** Stand the host's player still at a position. */
const placeAt = (page: Page, x: number, y: number) =>
  readWorld(page, (__world, [px, py]) => {
    const scene = __world.scene;
    __world.edit({
      players: [{
        id: scene.world.players[scene.localId].id,
        at: {
          x: px,
          y: py,
          z: scene.world.players[scene.localId].z,
        },
      }],
    });
  }, [x, y]);
const position = (page: Page) =>
  readWorld(page, (__world) => {
    const scene = __world.scene;
    return scene.world.players[scene.localId];
  });
async function startHost(page: Page, query = "") {
  await openWorld(page, `/?harness=1${query}`);
  await ready(page);
}
/** A tile south of the player holds the given kinds. */
async function setUp(page: Page, kinds: string[]) {
  await placeAt(page, 4, 2);
  for (const [i, kind] of kinds.entries()) {
    await drop(page, 4, 3, kind, i + 1);
  }
}
test("keyboard: interact opens the grid, IJKL selects, interact picks up, Escape closes", async ({ page }) => {
  await startHost(page);
  await page.keyboard.press("Backquote"); // show the hearing log in the video
  await setUp(page, KINDS.slice(0, 4));
  await facePlayer(page, 0, 1);
  await page.keyboard.press("Space");
  await page.keyboard.up("k");
  await expect.poll(async () => (await cells(page)).length).toBe(4);
  await expect.poll(() => selected(page)).toBe(0);
  await evidenceShot(page, "grid-four-stacks");
  await page.keyboard.press("l");
  await expect.poll(() => selected(page)).toBe(1);
  await page.keyboard.press("k");
  await expect.poll(() => selected(page)).toBe(3);
  await page.keyboard.press("j");
  await expect.poll(() => selected(page)).toBe(3);
  await evidenceShot(page, "grid-selected-coal");
  // The look control drives the grid, so the player stays where it stood.
  expect((await position(page))!.y).toBeCloseTo(2, 1);
  await page.keyboard.press("i");
  await page.keyboard.press("l");
  await expect.poll(() => selected(page)).toBe(1);
  await page.keyboard.press("Space"); // picks up coal ×2
  await expect.poll(() => inventory(page)).toEqual([
    { kind: "pickaxe", count: 1 },
    { kind: "stone sword", count: 1 },
    { kind: "coal", count: 2 },
  ]);
  await expect.poll(async () => (await cells(page)).length).toBe(3);
  expect(await systemLines(page)).toContain("Picked up coal ×2");
  await evidenceShot(page, "grid-after-pickup");
  // Escape closes the grid first and does not open the menu.
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await cells(page)).length).toBe(0);
  expect(await menuOpen(page)).toBe(false);
  // Open it again, then walk out of reach: it closes.
  await facePlayer(page, 0, 1);
  await page.keyboard.press("Space");
  await page.keyboard.up("k");
  await expect.poll(async () => (await cells(page)).length).toBe(3);
  await holdTicks(page, "a", 2); // west is cheap to hold, but reach is by tile
  await placeAt(page, 4, 5);
  await expect.poll(async () => (await cells(page)).length).toBe(0);
});
test("the sword aims across a pile and switching to the pickaxe opens it", async ({ page }) => {
  await startHost(page, "&combat=1");
  await setUp(page, ["coal", "iron ore"]);
  await page.keyboard.press("1");
  await waitFor(
    page,
    async () => (await position(page)).held === "stone sword",
  );
  await page.keyboard.down("k");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) =>
          w.scene.swordAim?.preview === true && w.scene.swordAim.octant === 2 &&
          !w.scene.tileAimMarker,
      ),
  );
  await page.keyboard.down("Space");
  await waitFor(
    page,
    () => readWorld(page, (w) => w.scene.swordAim?.startTick != null),
  );
  await evidenceShot(page, "sword-aim-over-drops", false);
  await page.keyboard.up("Space");
  await page.keyboard.up("k");
  expect(await cells(page)).toEqual([]);
  await page.keyboard.press("2");
  await waitFor(page, async () => (await position(page)).held === "pickaxe");
  await waitFor(page, () => readWorld(page, (w) => !w.scene.swings?.length));
  await page.keyboard.down("k");
  await page.keyboard.press("Space");
  await page.keyboard.up("k");
  await expect.poll(async () => (await cells(page)).length).toBe(2);
});

test("gamepad: the D-pad moves the selector, ZR picks up", async ({ page }) => {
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
      __testPad: typeof pad;
    }).__testPad = pad;
  });
  await startHost(page, "&gamepad-debug=1");
  await page.locator("#world").click();
  await setUp(page, KINDS.slice(0, 5));
  type Pad = {
    axes: number[];
    buttons: {
      pressed: boolean;
    }[];
  };
  /**
   * Hold a control for exactly one drawn frame, then let it go. A held D-pad or
   * stick repeats after a real-time delay, so a longer hold can count twice on
   * a slow machine.
   */
  const tap = async (down: (pad: Pad) => void, up: (pad: Pad) => void) => {
    await page.evaluate(
      ([downSource, upSource]) =>
        new Promise<void>((resolve) => {
          const pad = (globalThis as unknown as {
            __testPad: Pad;
          }).__testPad;
          new Function("pad", `(${downSource})(pad)`)(pad);
          requestAnimationFrame(() => {
            new Function("pad", `(${upSource})(pad)`)(pad);
            requestAnimationFrame(() => resolve());
          });
        }),
      [down.toString(), up.toString()],
    );
  };
  // The look stick aims south, interact opens the grid.
  await page.evaluate(() => {
    (globalThis as unknown as {
      __testPad: Pad;
    }).__testPad.axes[3] = 1;
  });
  await tap((pad) => {
    pad.buttons[7].pressed = true;
  }, (pad) => {
    pad.buttons[7].pressed = false;
    pad.axes[3] = 0;
  });
  await expect.poll(async () => (await cells(page)).length).toBe(5);
  await tap((pad) => {
    pad.buttons[15].pressed = true; // D-pad right
  }, (pad) => {
    pad.buttons[15].pressed = false;
  });
  await expect.poll(() => selected(page)).toBe(1);
  await tap((pad) => {
    pad.buttons[13].pressed = true; // D-pad down
  }, (pad) => {
    pad.buttons[13].pressed = false;
  });
  await expect.poll(() => selected(page)).toBe(4);
  // The D-pad did not walk the entity.
  expect((await position(page))!.y).toBeCloseTo(2, 1);
  await tap((pad) => {
    pad.axes[2] = -1; // look stick left
  }, (pad) => {
    pad.axes[2] = 0;
  });
  await expect.poll(() => selected(page)).toBe(3);
  await tap((pad) => {
    pad.buttons[7].pressed = true;
  }, (pad) => {
    pad.buttons[7].pressed = false;
  });
  await expect.poll(() => inventory(page)).toEqual([
    { kind: "pickaxe", count: 1 },
    { kind: "stone sword", count: 1 },
    { kind: "gold ore", count: 4 },
  ]);
});
test.describe("touch", () => {
  test.use({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
  });
  test("tapping a square selects it, the interact button picks it up", async ({ page }) => {
    await startHost(page);
    await placeAt(page, 4, 2);
    for (const [i, kind] of KINDS.slice(0, 6).entries()) {
      await drop(page, 4, 3, kind, i + 1);
    }
    // No aim: the player's own tile holds the stacks, so the interact button opens the grid.
    await tapUi(page, "btn:interact");
    await expect.poll(async () => (await cells(page)).length).toBe(6);
    await tapUi(page, "take:lapis");
    await expect.poll(() => selected(page)).toBe(4);
    await evidenceShot(page, "grid-touch-selected");
    await tapUi(page, "btn:pickup-take");
    await expect.poll(() => inventory(page)).toEqual([
      { kind: "pickaxe", count: 1 },
      { kind: "stone sword", count: 1 },
      { kind: "lapis", count: 5 },
    ]);
    await expect.poll(async () => (await cells(page)).length).toBe(5);
  });
});
