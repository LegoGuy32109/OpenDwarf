import { expect, test } from "./fixtures.ts";
import { swingRecoveryStart } from "../../src/shared/melee.js";
import { evidenceShot } from "./evidence.ts";
import { waitFor, waitTicks } from "./time.ts";
import { ready, tapUi, uiCenter, uiRect } from "./ui.ts";
import { facePlayer, openWorld, placePlayer, readWorld } from "./world.ts";

test("number keys swap through a gray fill and the ready sword attacks while standing still", async ({ page }) => {
  await openWorld(page, "/?harness=1&combat=1");
  await ready(page);
  expect(await readWorld(page, (w) => w.ui.layout().byId.get("hotbar:0")?.text))
    .toBe("1");
  await page.keyboard.press("1");
  await waitFor(page, () =>
    readWorld(page, (w) => {
      const cell = w.ui.layout().byId.get("hotbar:0");
      return cell?.on === true && cell.fill !== undefined && cell.fill < 1 &&
        w.ui.layout().byId.get("icon:held")?.item === "pickaxe";
    }));
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) => w.ui.layout().byId.get("icon:held")?.item === "stone sword",
      ),
  );
  await evidenceShot(page, "hotbar-keyboard");
  await placePlayer(page, 8.3, 7, 1);
  await waitFor(
    page,
    () => readWorld(page, (w) => !w.scene.world.players["monster-zombie"]),
  );
});

test.describe("portrait guest", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("touch assigns from the bag and a guest swing defeats the host's zombie", async ({ page: host, context }) => {
    await openWorld(host, "/?harness=1&combat=1");
    await ready(host);
    const session = await readWorld(host, (w) => w.scene.sessionId);
    const guest = await context.newPage();
    await openWorld(guest, `/join/${session}?harness=1&safe=47,0,34,0`);
    await ready(guest);
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.localId.startsWith("peer-")),
    );
    const id = await readWorld(guest, (w) => w.scene.localId);
    await placePlayer(host, 9, 9, 1, id);
    const bag = await uiRect(guest, "btn:bag");
    const third = await uiRect(guest, "hotbar:2");
    expect(bag.x - third.x - third.w).toBeGreaterThan(8);
    expect(
      await readWorld(guest, (w) => w.ui.layout().byId.get("hotbar:0")?.text),
    ).toBeUndefined();
    await tapUi(guest, "btn:bag");
    await tapUi(guest, "slot:stone sword");
    await tapUi(guest, "hotbar:2");
    await waitFor(
      guest,
      () =>
        readWorld(guest, (w) => w.scene.hotbarFeed?.slots[2] === "stone sword"),
    );
    expect(await readWorld(guest, (w) => w.scene.heldFeed)).toBe("pickaxe");
    await tapUi(guest, "btn:bag");
    await tapUi(guest, "hotbar:0");
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.heldFeed === "stone sword"),
    );
    await evidenceShot(guest, "hotbar-portrait");
    const action = await uiCenter(guest, "btn:interact");
    const cdp = await context.newCDPSession(guest);
    const touch = (
      type: "touchStart" | "touchMove" | "touchEnd",
      touchPoints: { x: number; y: number }[],
    ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await touch("touchStart", [action]);
    await touch("touchMove", [{ x: action.x, y: action.y - 60 }]);
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.actionGesture?.y === -1),
    );
    await waitTicks(host, 2);
    await placePlayer(host, 9, 7.75, 1, id);
    await waitTicks(host, 6);
    expect(
      await readWorld(
        host,
        (w) => w.scene.world.players["monster-zombie"].health,
      ),
    ).toBe(3);
    await touch("touchEnd", []);
    await waitFor(
      guest,
      () =>
        readWorld(
          guest,
          (w) =>
            w.scene.swings?.some((s) =>
              s.id === w.scene.localId && s.octant === 6
            ) === true,
        ),
    );
    await waitFor(
      guest,
      () =>
        readWorld(
          guest,
          (w) => w.scene.world.players["monster-zombie"]?.health === 2,
        ),
    );
    await waitFor(guest, () =>
      readWorld(guest, (w) => {
        const corpse = w.scene.world.players["monster-zombie"];
        return corpse?.health === 0 && corpse.x === 9 && corpse.y === 7;
      }));
    await waitFor(
      host,
      () => readWorld(host, (w) => !w.scene.world.players["monster-zombie"]),
    );
    await waitFor(
      guest,
      () => readWorld(guest, (w) => !w.scene.world.players["monster-zombie"]),
    );
    await waitTicks(guest, 2);
  });
});

test("the action key stays disarmed in recovery and works on a fresh press afterward", async ({ page }) => {
  await openWorld(page, "/?harness=1&combat=1");
  await ready(page);
  await page.keyboard.press("1");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) => w.ui.layout().byId.get("icon:held")?.item === "stone sword",
      ),
  );
  await page.keyboard.press("Space");
  const swing = () =>
    readWorld(
      page,
      (w) => w.scene.swings?.find((entry) => entry.id === w.scene.localId),
    );
  await waitFor(page, async () => Boolean(await swing()));
  const recovery = swingRecoveryStart((await swing())!);
  await waitFor(
    page,
    () => readWorld(page, (w, tick) => w.scene.world.tick >= tick, recovery),
  );
  await page.keyboard.down("Space");
  expect(await readWorld(page, (w) => w.scene.actionGesture?.down)).toBe(false);
  await waitFor(page, async () => !await swing());
  expect(await readWorld(page, (w) => w.scene.actionGesture?.down)).toBe(false);
  await page.keyboard.up("Space");
  await page.keyboard.press("Space");
  await waitFor(page, async () => Boolean(await swing()));
});

test("a guest sees the skeleton wind up and receives host-owned damage", async ({ page: host, context }) => {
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
  await placePlayer(host, 21.75, 8, 1, id);
  await waitFor(
    guest,
    () =>
      readWorld(
        guest,
        (w) =>
          w.scene.swings?.some((entry) =>
            entry.id === "monster-skeleton" && entry.kind === "stone sword"
          ) ===
            true,
      ),
  );
  await waitFor(
    guest,
    () =>
      readWorld(
        guest,
        (w) => w.scene.world.players[w.scene.localId]?.health === 5,
      ),
  );
  expect(
    await readWorld(host, (w, who) => w.scene.world.players[who]?.health, id),
  ).toBe(5);
});

test("a manual octant swing hits a guest while auto-attacks leave the guest alone", async ({ page: host, context }) => {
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
  await placePlayer(host, 15, 16, 1);
  await placePlayer(host, 15.75, 16, 1, id);
  await facePlayer(host, 1, 0);
  await host.keyboard.press("1");
  await waitFor(
    host,
    () =>
      readWorld(
        host,
        (w) => w.ui.layout().byId.get("icon:held")?.item === "stone sword",
      ),
  );
  await waitTicks(host, 12);
  expect(
    await readWorld(host, (w, id) => w.scene.world.players[id]?.health, id),
  ).toBe(6);
  await host.keyboard.press("Space");
  await waitFor(
    guest,
    () =>
      readWorld(
        guest,
        (w) => w.scene.world.players[w.scene.localId]?.health === 5,
      ),
  );
});
