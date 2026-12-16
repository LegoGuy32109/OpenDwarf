import { COBBLESTONE } from "../../src/shared/materials.js";
import { facePlayer, setTile } from "./world.ts";
import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { type Page } from "@playwright/test";
import { evidenceShot } from "./evidence.ts";
import { ready } from "./ui.ts";
import { waitFor } from "./time.ts";
const cursor = (page: Page) => readWorld(page, (__world) => __world.cursor());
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
test("the cursor draws the held item's icon and follows a change of held item", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  // Row y 1 holds stone at x 2; row y 2 is open floor.
  await placeAt(page, 2, 2);
  await facePlayer(page, 0, -1);
  await expect.poll(async () => (await cursor(page))?.tile).toEqual({
    x: 2,
    y: 1,
    z: 1,
  });
  const pickaxe = await cursor(page);
  expectCursor(pickaxe, {
    held: "pickaxe",
    tile: { x: 2, y: 1, z: 1 },
    color: "#ffffff",
    opacity: 0.25,
  });
  expect(pickaxe.iconFrame).not.toBeNull();
  await evidenceShot(page, "cursor-rock-pickaxe");
  await page.keyboard.up("i");
  await hold(page, "stone");
  await facePlayer(page, 0, 1);
  await expect.poll(async () => {
    const c = await cursor(page);
    return c && { held: c.held, tile: c.tile };
  }).toEqual({ held: "stone", tile: { x: 2, y: 3, z: 1 } });
  const stone = await cursor(page);
  expectCursor(stone, {
    held: "stone",
    tile: { x: 2, y: 3, z: 1 },
    iconFrame: 0,
  });
  expect(stone.iconFrame).not.toBe(pickaxe.iconFrame);
  // Until the reach rules fill `interactPreview`, the icon is dimmed.
  expect(stone.iconOpacity).toBe(stone.preview === null ? 0.35 : 1);
  await evidenceShot(page, "cursor-open-stone");
  await page.keyboard.up("k");
});

test("pickaxe aim marks cobblestone until mining begins", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await placeAt(page, 5, 5);
  await setTile(page, 5, 4, 1, COBBLESTONE);
  await page.keyboard.down("i");
  await waitFor(page, async () => (await cursor(page))?.squareOpacity === 0.8);
  expectCursor(await cursor(page), {
    held: "pickaxe",
    tile: { x: 5, y: 4, z: 1 },
    label: undefined,
  });
  await evidenceShot(page, "cobblestone-pickaxe-aim", false);
  await page.keyboard.down("Space");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) =>
          w.scene.mining.some((entry) =>
            entry.id === w.scene.localId && entry.x === 5 && entry.y === 4
          ) && w.cursor()?.squareOpacity === 0,
      ),
  );
  await evidenceShot(page, "cobblestone-pickaxe-mining", false);
  await page.keyboard.up("Space");
  await page.keyboard.up("i");
});
const hold = (page: Page, kind: string) =>
  readWorld(page, (world, kind) =>
    world.edit({
      players: [{
        id: world.scene.localId,
        inventory: [{ kind, count: 1 }],
        held: kind,
      }],
    }), kind);

type Cursor = NonNullable<Awaited<ReturnType<typeof cursor>>>;
function expectCursor(
  value: Awaited<ReturnType<typeof cursor>>,
  expected: Partial<Cursor>,
): asserts value is Cursor {
  expect(value).toMatchObject(expected);
}
