import { expect, test } from "./fixtures.ts";
import { waitFor, waitTicks } from "./time.ts";
import { ready } from "./ui.ts";
import { openWorld, placePlayer, readWorld } from "./world.ts";

test("the normal cave exposes a roaming pack past the safe approach", async ({ page }) => {
  await openWorld(page, "/?harness=1&combat=1&cave-mobs=1&layout=room");
  await ready(page);
  const mobs = () =>
    readWorld(
      page,
      (w) =>
        Object.values(w.scene.world.players).filter((entity) => entity.monster)
          .map(({ id, monster }) => ({ id, monster })),
    );
  const hostilePack = async () =>
    (await mobs()).filter(({ monster }) => monster !== "bat");
  await waitTicks(page, 45);
  expect(await mobs()).toEqual([]);
  await placePlayer(page, 36, 12, 1);
  await waitFor(page, async () => (await hostilePack()).length > 0);
  const pack = await hostilePack();
  expect(pack.length).toBeLessThanOrEqual(2);
  expect(pack.every(({ id }) => id.startsWith("cave-"))).toBe(true);
  expect((await mobs()).filter(({ monster }) => monster === "bat").length)
    .toBeLessThanOrEqual(1);

  // Move the dwarf adjacent to a roaming mob on open terrain. The host must
  // resolve a real encounter while the same pack remains active.
  const at = await readWorld(page, async (w) => {
    const { OPEN, readTile } = await import(
      new URL("../src/shared/terrain.js", document.baseURI).href
    );
    for (const mob of Object.values(w.scene.world.players)) {
      if (!mob.monster || mob.monster === "bat") continue;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const x = mob.x + dx * 0.75, y = mob.y + dy * 0.75;
        const tx = Math.floor(x + 0.5), ty = Math.floor(y + 0.5);
        if (
          (x - 16) ** 2 + (y - 15) ** 2 >= 16 ** 2 &&
          readTile(w.scene.world, tx, ty, mob.z) === OPEN &&
          readTile(
              w.scene.world,
              Math.floor(mob.x + 0.5) + dx,
              Math.floor(mob.y + 0.5) + dy,
              mob.z,
            ) === OPEN
        ) {
          return { x, y, z: mob.z };
        }
      }
    }
    return null;
  });
  if (!at) throw new Error("Could not approach the cave pack on open floor");
  await placePlayer(page, at.x, at.y, at.z);
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) => (w.scene.world.players[w.scene.localId].health ?? 6) < 6,
      ),
  );
});
