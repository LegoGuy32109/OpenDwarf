import { openWorld, placePlayer, readWorld, startWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { waitFor } from "./time.ts";
import { ready } from "./ui.ts";
import { OPEN, STONE } from "../../src/shared/terrain.js";
import { worldBuilder } from "../../src/shared/world-builder.js";

test("a guest sees drops only on visible play cells, with hidden drops behind a wall", async ({ browser }) => {
  const host = await browser.newPage();
  const guest = await browser.newPage();
  await openWorld(host, "/?harness=1");
  await ready(host);
  const session = await readWorld(host, (__world) => __world.scene.sessionId);
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await expect.poll(() => readWorld(guest, (__world) => __world.scene.localId))
    .toMatch(/^peer-/);
  const guestId = await readWorld(guest, (__world) => __world.scene.localId);
  // Put the pillar in place before the guest first sees the room.
  await readWorld(host, (__world, who) => {
    const terrain = __world.materials;
    const scene = __world.scene;
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) {
        __world.edit({
          tiles: [{
            bounds: {
              minX: x,
              maxX: x,
              minY: y,
              maxY: y,
              minZ: 0,
              maxZ: 0,
            },
            material: terrain.STONE,
          }],
        });
        __world.edit({
          tiles: [{
            bounds: {
              minX: x,
              maxX: x,
              minY: y,
              maxY: y,
              minZ: 1,
              maxZ: 1,
            },
            material: terrain.OPEN,
          }],
        });
        __world.edit({
          tiles: [{
            bounds: {
              minX: x,
              maxX: x,
              minY: y,
              maxY: y,
              minZ: 2,
              maxZ: 2,
            },
            material: terrain.STONE,
          }],
        });
      }
    }
    __world.edit({
      tiles: [{
        bounds: {
          minX: 6,
          maxX: 6,
          minY: 5,
          maxY: 5,
          minZ: 1,
          maxZ: 1,
        },
        material: terrain.STONE,
      }],
    });
    __world.edit({
      players: [{
        id: scene.world.players[who].id,
        at: {
          x: 6,
          y: 6,
          z: 1,
        },
      }],
    });
  }, guestId);
  await expect.poll(() =>
    readWorld(guest, (__world) => __world.scene.visibility.visible.has("6,6,1"))
  ).toBe(true);
  await readWorld(host, (__world) => {
    __world.edit({
      drops: [{
        at: { x: 7, y: 6, z: 1 },
        kind: "coal",
        count: 1,
      }],
    });
    __world.edit({
      drops: [{
        at: { x: 7, y: 3, z: 1 },
        kind: "coal",
        count: 1,
      }],
    });
  });
  const seen = () =>
    readWorld(
      guest,
      (__world) =>
        __world.scene.items.map((item) => `${item.x},${item.y},${item.z}`),
    );
  await expect.poll(seen).toContain("7,6,1");
  expect(await seen()).not.toContain("7,3,1");
  await evidenceShot(guest, "reach-item-around-corner");
  await Promise.all([host.close(), guest.close()]);
});

test("a guest can see a diagonal opening after mining it through one open side", async ({ page: host, context }) => {
  const site = worldBuilder().planar().base(STONE)
    .tile({ x: 2, y: 2, z: 1 }, OPEN)
    .tile({ x: 6, y: 6, z: 1 }, OPEN)
    .tile({ x: 7, y: 6, z: 1 }, OPEN)
    .spawn({ x: 2, y: 2, z: 1 })
    .spawn({ x: 6, y: 6, z: 1 })
    .definition();
  await startWorld(host, site);
  await ready(host);
  const guest = await context.newPage();
  const session = await readWorld(host, (w) => w.scene.sessionId);
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await waitFor(
    guest,
    async () =>
      await readWorld(guest, (w) => w.scene.localId.startsWith("peer-")),
  );
  const id = await readWorld(guest, (w) => w.scene.localId);
  await placePlayer(host, 6, 6, 1, id);
  await waitFor(
    guest,
    async () =>
      await readWorld(guest, (w) => w.scene.visibility.visible.has("7,5,1")),
  );
  let renewAt = 0;
  await waitFor(guest, async () => {
    const { open, sent, tick } = await readWorld(guest, (w, next) => {
      const tick = w.scene.world.tick;
      const open = w.scene.world.chunks.get("0,0")?.[256 + 5 * 16 + 7] ===
        w.materials.OPEN;
      const sent = !open && tick >= next &&
        w.send({ type: "mine-hold", x: 7, y: 5, z: 1 });
      return { open, sent, tick };
    }, renewAt);
    if (sent) renewAt = tick + 4;
    return open;
  }, { message: "guest receives the opened diagonal" });
  const seen = await readWorld(guest, (w) => ({
    opening: w.scene.visibility.visible.has("7,5,1"),
    floor: w.scene.visibility.visible.has("7,5,0"),
    beyond: w.scene.visibility.visible.has("7,4,1"),
  }));
  expect(seen).toEqual({ opening: true, floor: true, beyond: false });
  await evidenceShot(guest, "reach-mined-diagonal-opening");
});
