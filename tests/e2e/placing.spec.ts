import { facePlayer } from "./world.ts";
import { giveItems as give } from "./world.ts";
import { openWorld, readWorld } from "./world.ts";
import { expect, test } from "./fixtures.ts";
import { type Page } from "@playwright/test";
import { evidenceShot } from "./evidence.ts";
import { ready, tapUi } from "./ui.ts";
import { COBBLESTONE } from "../../src/shared/materials.js";
type Stack = {
  kind: string;
  count: number;
};
const OPEN = 1;
// The authored ore row is at y 1 of level 1, with stone at x 2. Row y 2 is open floor.
const ROW_Y = 1;
const od = (page: Page) => readWorld(page, (__world) => __world.scene.localId);
const tile = (page: Page, x: number, y = ROW_Y) =>
  readWorld(
    page,
    (__world, [tx, ty]) =>
      __world.scene.world.chunks.get("0,0")?.[256 + ty * 16 + tx] ?? -1,
    [x, y],
  );
const notice = (page: Page) =>
  readWorld(page, (__world) => __world.scene.notice?.text ?? "");
/** The local player's stone count, as the page shows it. */
const stones = (page: Page) =>
  readWorld(page, (__world) => {
    const scene = __world.scene;
    const inventory = scene.inventory ??
      (scene.world.players[scene.localId] as unknown as {
        inventory: Stack[];
      })
        .inventory;
    return inventory.find((stack) => stack.kind === "stone")?.count ?? 0;
  });
/** Host without the corner NPC: it walks the 2x2 square at (2, 2) these specs build on. */
async function startHost(page: Page) {
  await openWorld(page, "/?harness=1");
  await ready(page);
}
test(
  "the host places a guest's selected stone once and rejects an occupied tile",
  { tag: "@smoke" },
  async ({ browser }) => {
    const host = await browser.newPage();
    const guest = await browser.newPage();
    await startHost(host);
    const session = await readWorld(host, (__world) => __world.scene.sessionId);
    await openWorld(guest, `/join/${session}?harness=1`);
    await ready(guest);
    await expect.poll(() => od(guest)).toMatch(/^peer-/);
    const guestId = await od(guest);
    await readWorld(host, (__world, id) => {
      const scene = __world.scene;
      const player = scene.world.players[id];
      __world.edit({
        players: [{
          id: player.id,
          inventory: [{
            kind: "stone",
            count: 2,
          }],
        }],
      });
      __world.edit({
        players: [{
          id: player.id,
          at: {
            x: 5,
            y: 3,
            z: player.z,
          },
        }],
      });
    }, guestId);
    await expect.poll(() => stones(guest)).toBe(2);
    await readWorld(
      guest,
      (__world) => __world.send({ type: "hold", kind: "stone" }),
    );
    await expect.poll(() =>
      readWorld(host, (__world, id) =>
        (__world.scene.world.players[id] as {
          held?: string;
        }).held, guestId)
    ).toBe("stone");
    // The guest aims from what it knows: its held item and its own position.
    await expect.poll(() =>
      readWorld(guest, (__world) => {
        const scene = __world.scene as unknown as {
          heldFeed?: string;
          localId: string;
          world: {
            players: Record<string, {
              x: number;
              y: number;
            }>;
          };
        };
        const self = scene.world.players[scene.localId];
        return `${scene.heldFeed} ${self?.x},${self?.y}`;
      })
    ).toBe("stone 5,3");
    // North of the guest is the ore row; place on the open tile to the east.
    await facePlayer(host, 1, 0, guestId);
    await expect.poll(() =>
      readWorld(guest, (w) => w.scene.world.players[w.scene.localId].facing)
    ).toEqual({ x: 1, y: 0 });
    expect(await tile(host, 6, 3)).toBe(OPEN);
    await guest.keyboard.press("Space");
    await expect.poll(() => tile(host, 6, 3)).toBe(COBBLESTONE);
    await expect.poll(() => tile(guest, 6, 3)).toBe(COBBLESTONE);
    await guest.keyboard.down("l");
    await expect.poll(() => readWorld(guest, (w) => w.cursor()?.label))
      .toBe("Cobblestone");
    await evidenceShot(guest, "placed-cobblestone-highlight");
    await guest.keyboard.up("l");
    await expect.poll(() => stones(guest)).toBe(1);
    await readWorld(
      guest,
      (__world) => __world.send({ type: "place", x: 6, y: 3, z: 1 }),
    );
    await expect.poll(() => notice(guest)).toBe("tile is not open");
    expect(await stones(guest)).toBe(1);
    await Promise.all([host.close(), guest.close()]);
  },
);
test.describe("phone interact button", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  test("the bag tile shows the stone icon while stone is held", async ({ page }) => {
    await startHost(page);
    await evidenceShot(page, "interact-pickaxe-icon");
    await give(page, "stone", 4);
    await tapUi(page, "btn:bag");
    await tapUi(page, "slot:stone");
    await tapUi(page, "btn:bag-close");
    expect(
      await readWorld(page, (w) => w.ui.layout().byId.get("btn:bag")?.item),
    ).toBe(
      "stone",
    );
    await evidenceShot(page, "interact-stone-icon");
  });
});
