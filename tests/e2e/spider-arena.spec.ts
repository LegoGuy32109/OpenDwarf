import { evidenceShot } from "./evidence.ts";
import { expect, test } from "./fixtures.ts";
import { waitFor } from "./time.ts";
import { ready } from "./ui.ts";
import { openWorld, placePlayer, readWorld } from "./world.ts";

type Crouch = {
  species?: string;
  velocity: (number | undefined)[];
  publicSwing: boolean;
};

test("a guest sees the spider crouch and receives host-resolved bite damage", async ({ page: host, context }) => {
  await openWorld(host, "/?harness=1&combat=1&encounters=1&layout=room");
  await ready(host);
  const session = await readWorld(host, (w) => w.scene.sessionId);
  const guest = await context.newPage();
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await waitFor(
    guest,
    () =>
      readWorld(guest, (w) =>
        w.scene.localId.startsWith("peer-") &&
        w.scene.world.players[w.scene.localId]?.health === 6),
  );
  const id = await readWorld(guest, (w) => w.scene.localId);
  const spider = await readWorld(
    host,
    (w) => w.scene.world.players["monster-spider"],
  );
  await placePlayer(host, spider.x, spider.y + 0.8, spider.z, id);

  const report = await readWorld(
    guest,
    (w) =>
      new Promise<{ crouch?: Crouch; health?: number }>((resolve) => {
        const deadline = w.scene.world.tick + 120;
        let crouch: Crouch | undefined;
        let health: number | undefined;
        function sample() {
          const spider = w.scene.world.players["monster-spider"];
          const self = w.scene.world.players[w.scene.localId];
          if (spider?.crouching && !crouch) {
            crouch = {
              species: spider.monster,
              velocity: [spider.vx, spider.vy],
              publicSwing: w.scene.swings?.some((entry) =>
                entry.id === spider.id
              ) ?? false,
            };
          }
          if (self?.health !== undefined && self.health < 6) {
            health ??= self.health;
          }
          if (
            (crouch && health !== undefined) || w.scene.world.tick >= deadline
          ) {
            resolve({ crouch, health });
          } else requestAnimationFrame(sample);
        }
        sample();
      }),
  );
  expect(report.crouch).toEqual({
    species: "spider",
    velocity: [0, 0],
    publicSwing: false,
  });
  expect(report.health).toBeLessThan(6);
  expect(
    await readWorld(host, (w, who) => w.scene.world.players[who]?.health, id),
  ).toBeLessThan(6);
  await evidenceShot(guest, "spider-arena");
});
