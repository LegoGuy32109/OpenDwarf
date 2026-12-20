import { expect, test } from "./fixtures.ts";
import {
  ENEMY_PUNCH,
  SWING_ANIMATION_TICKS,
  SWING_START_DELAY,
  swingRecoveryStart,
} from "../../src/shared/melee.js";
import { evidenceShot } from "./evidence.ts";
import { holdTicks, waitFor, waitTicks } from "./time.ts";
import { ready, tapUi, uiCenter, uiRect } from "./ui.ts";
import { facePlayer, openWorld, placePlayer, readWorld } from "./world.ts";

test("the spawn-room dummy flashes when the ready sword hits it", async ({ page }) => {
  await openWorld(page, "/?harness=1&combat=1&layout=room");
  await ready(page);
  await placePlayer(page, 14, 17, 1);
  await page.keyboard.press("1");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) => Boolean(w.scene.world.players["training-dummy"].hitTick),
      ),
  );
  await evidenceShot(page, "spawn-training-dummy", false);
  const dummy = await readWorld(
    page,
    (w) => w.scene.world.players["training-dummy"],
  );
  expect(dummy).toMatchObject({ x: 13, y: 17, role: "training-dummy" });
  expect(dummy.health).toBeUndefined();
});

test("a cave bat flees when it hears sprinting", async ({ page }) => {
  await openWorld(page, "/?harness=1&combat=1&cave-mobs=1&layout=room");
  await ready(page);
  await placePlayer(page, 36, 12, 1);
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) =>
          Object.values(w.scene.world.players).some((p) => p.monster === "bat"),
      ),
  );
  const batId = await readWorld(page, (w) => {
    const bat = Object.values(w.scene.world.players).find((p) =>
      p.monster === "bat"
    )!;
    const { x, y, z } = bat;
    w.edit({
      tiles: [{
        material: w.materials.OPEN,
        bounds: {
          minX: Math.floor(x) - 2,
          maxX: Math.ceil(x) + 6,
          minY: Math.floor(y) - 3,
          maxY: Math.ceil(y) + 3,
          minZ: z,
          maxZ: z,
        },
      }],
      players: [{ id: w.scene.localId, at: { x, y: y + 1, z } }],
    });
    return bat.id;
  });
  await page.keyboard.down("ShiftLeft");
  await page.keyboard.down("d");
  try {
    await waitFor(page, () =>
      readWorld(page, (w, id) => {
        const bat = w.scene.world.players[id];
        return Math.hypot(bat.vx ?? 0, bat.vy ?? 0) > 2;
      }, batId));
    await evidenceShot(page, "cave-bat-fleeing", false);
  } finally {
    await page.keyboard.up("d");
    await page.keyboard.up("ShiftLeft");
  }
});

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
    const guide = () =>
      readWorld(guest, (w) => w.scene.ui?.state.touchActionGuide);
    await waitFor(
      guest,
      async () => (await guide())?.octant === null,
    );
    const origin = (await guide())!;
    expect(origin.x).toBeCloseTo(action.x, 0);
    expect(origin.y).toBeCloseTo(action.y, 0);
    const drags = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [1, -1],
      [0, -1],
    ];
    const octants = [0, 1, 2, 3, 4, 5, 7, 6];
    for (const [index, [dx, dy]] of drags.entries()) {
      await touch("touchMove", [{
        x: action.x + dx * 50,
        y: action.y + dy * 50,
      }]);
      await waitFor(
        guest,
        async () => (await guide())?.octant === octants[index],
      );
    }
    expect(await guide()).toEqual({ ...origin, octant: 6 });
    await evidenceShot(guest, "touch-attack-guide-north");
    await waitTicks(host, 2);
    await placePlayer(host, 9, 7.75, 1, id);
    await waitTicks(host, 12);
    expect(
      await readWorld(host, (w, id) =>
        w.scene.swings?.some(
          (swing) => swing.id === id,
        ), id),
    ).toBe(false);
    expect(
      await readWorld(
        host,
        (w) => w.scene.world.players["monster-zombie"].health,
      ),
    ).toBe(3);
    await touch("touchEnd", []);
    await waitFor(guest, async () => (await guide()) === undefined);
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
        readWorld(guest, (w) => {
          const swing = w.scene.swings?.find((s) => s.id === w.scene.localId);
          const health = w.scene.world.players["monster-zombie"]?.health;
          return swing?.octant === 6 && health === (swing.timed ? 1 : 2);
        }),
    );
    const resting = await readWorld(guest, (w) => {
      const { x, y } = w.scene.world.players["monster-zombie"];
      return { x, y };
    });
    await waitFor(guest, () =>
      readWorld(guest, (w, at) => {
        const corpse = w.scene.world.players["monster-zombie"];
        return corpse?.health === 0 && corpse.x === at.x && corpse.y === at.y;
      }, resting));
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

test("a guest holding IJKL aim suppresses auto-attacks until returning to neutral", async ({ page: host, context }) => {
  await openWorld(host, "/?harness=1&combat=1");
  await ready(host);
  const session = await readWorld(host, (w) => w.scene.sessionId);
  const guest = await context.newPage();
  await guest.bringToFront();
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await waitFor(
    guest,
    () =>
      readWorld(guest, (w) =>
        w.scene.localId.startsWith("peer-") &&
        w.scene.hotbarFeed?.slots[0] === "stone sword" &&
        w.scene.inventoryFeed?.some((stack) => stack.kind === "stone sword") ===
          true),
    { message: "guest received the initial hotbar and inventory" },
  );
  const id = await readWorld(guest, (w) => w.scene.localId);
  await placePlayer(host, 9, 9, 1, id);
  await guest.keyboard.press("1");
  await waitFor(
    guest,
    () => readWorld(guest, (w) => w.scene.heldFeed === "stone sword"),
    { message: "host equipped the guest sword" },
  );
  await guest.keyboard.down("i");
  try {
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.swordAim?.preview === true),
    );
    // The ordered channel delivers the aim input before this message.
    expect(
      await readWorld(
        guest,
        (w) => w.send({ type: "message", text: "Aim ready" }),
      ),
    ).toBe(true);
    await waitFor(
      host,
      () =>
        readWorld(
          host,
          (w) => w.scene.chatFeed.some((entry) => entry.text === "Aim ready"),
        ),
      { message: "host received the input after the aim command" },
    );
    await placePlayer(host, 9, 7.75, 1, id);
    await waitTicks(host, 15);
    expect(
      await readWorld(
        host,
        (w) => w.scene.world.players["monster-zombie"]?.health,
      ),
    )
      .toBe(3);
    expect(
      await readWorld(host, (w, id) =>
        w.scene.swings?.some(
          (swing) => swing.id === id,
        ), id),
    ).toBe(false);
    await evidenceShot(guest, "guest-sword-aim", false);
  } finally {
    await guest.keyboard.up("i");
  }
  await waitFor(
    host,
    () =>
      readWorld(
        host,
        (w) => w.scene.world.players["monster-zombie"]?.health === 2,
      ),
  );
});

test("a guest sees another guest swing even when their clocks drift", async ({ page: host, context }) => {
  await openWorld(host, "/?harness=1&combat=1");
  await ready(host);
  const session = await readWorld(host, (w) => w.scene.sessionId);
  const joinGuest = async () => {
    const guest = await context.newPage();
    await guest.bringToFront();
    await openWorld(guest, `/join/${session}?harness=1`);
    await ready(guest);
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.metrics?.joinMs != null),
    );
    return guest;
  };
  const attacker = await joinGuest();
  const observer = await joinGuest();
  const id = await readWorld(attacker, (w) => w.scene.localId);
  const observerId = await readWorld(observer, (w) => w.scene.localId);
  await placePlayer(host, 7, 7, 1, id);
  await placePlayer(host, 9, 7, 1, observerId);
  await waitFor(
    observer,
    () =>
      readWorld(observer, (w, id) => w.scene.world.players[id]?.x === 7, id),
  );
  await attacker.keyboard.press("1");
  await waitFor(
    attacker,
    () => readWorld(attacker, (w) => w.scene.heldFeed === "stone sword"),
  );

  // A clock jump models a guest getting ahead of the host between snapshots.
  await readWorld(observer, (w) => {
    w.scene.world.tick += 40;
  });
  await holdTicks(attacker, "Space", 2);
  await waitFor(
    observer,
    () =>
      readWorld(observer, (w, { id, delay, duration }) => {
        const swing = w.scene.swings?.find((entry) => entry.id === id);
        if (!swing) return false;
        const elapsed = w.scene.world.tick - swing.startTick - delay;
        return elapsed >= 1 && elapsed < duration;
      }, { id, delay: SWING_START_DELAY, duration: SWING_ANIMATION_TICKS }),
    {
      maxTicks: 30,
      message: "remote swing entering its animation window",
    },
  );
  await evidenceShot(observer, "peer-sword-swing", false);
});

test("held aim remains visible in recovery and a fresh press charges again afterward", async ({ page }) => {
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
  await page.keyboard.down("l");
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
    () =>
      readWorld(
        page,
        (w, tick) =>
          w.scene.world.tick >= tick && w.scene.swordAim?.preview === true &&
          w.scene.swordAim.octant === 0 && w.scene.swordAim.startTick === null,
        recovery,
      ),
  );
  await page.keyboard.down("Space");
  expect(await readWorld(page, (w) => w.scene.actionGesture?.down)).toBe(false);
  await evidenceShot(page, "sword-aim-recovery", false);
  await waitFor(page, async () => !await swing());
  expect(await readWorld(page, (w) => w.scene.actionGesture?.down)).toBe(false);
  await page.keyboard.up("Space");
  await page.keyboard.down("Space");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) =>
          w.scene.swordAim?.octant === 0 && w.scene.swordAim?.startTick != null,
      ),
  );
  await page.keyboard.up("Space");
  await waitFor(page, async () => Boolean(await swing()));
  await page.keyboard.up("l");
  await waitFor(
    page,
    () => readWorld(page, (w) => w.scene.swordAim?.preview === false),
  );
});

test("a guest sees the skeleton move while swinging and receives host-owned damage", async ({ page: host, context }) => {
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
        (w, kind) =>
          w.scene.swings?.some((entry) =>
            entry.id === "monster-skeleton" && entry.kind === kind
          ) === true,
        ENEMY_PUNCH,
      ),
  );
  const swingX = await readWorld(
    guest,
    (w) => w.scene.world.players["monster-skeleton"].x,
  );
  await waitFor(
    guest,
    () =>
      readWorld(
        guest,
        (w, startX) =>
          w.scene.world.players["monster-skeleton"].x < startX - 0.04 &&
          w.scene.swings?.some((entry) =>
              entry.id === "monster-skeleton" && entry.octant === 4
            ) === true,
        swingX,
      ),
  );
  let hit: { health?: number; healthBeforeHit?: number } | undefined;
  await waitFor(guest, async () => {
    hit = await readWorld(guest, (w) => {
      const player = w.scene.world.players[w.scene.localId];
      return {
        health: player?.health,
        healthBeforeHit: player?.healthBeforeHit,
      };
    });
    return hit.health === 5;
  });
  expect(hit?.healthBeforeHit).toBe(6);
  const hostHealth = await readWorld(
    host,
    (w, who) => w.scene.world.players[who]?.health,
    id,
  );
  expect(hostHealth).toBeDefined();
  expect(hostHealth!).toBeLessThanOrEqual(5);
  await evidenceShot(guest, "player-health-bar-after-hit", false);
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

test("an amber crit pushes a guest and locks their movement until the stun expires", async ({ page: host, context }) => {
  await openWorld(host, "/?harness=1&combat=1&encounters=1&layout=room");
  await ready(host);
  const session = await readWorld(host, (w) => w.scene.sessionId);
  const guest = await context.newPage();
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await waitFor(
    guest,
    () =>
      readWorld(
        guest,
        (w) =>
          w.scene.world.players[w.scene.localId]?.health === 6 &&
          w.scene.localId.startsWith("peer-"),
      ),
  );
  const id = await readWorld(guest, (w) => w.scene.localId);
  await placePlayer(host, 15, 16, 1);
  await placePlayer(host, 15.8, 16, 1, id);
  await facePlayer(host, 1, 0);
  await host.bringToFront();
  await host.keyboard.press("1");
  await waitFor(
    host,
    () =>
      readWorld(
        host,
        (w) => w.ui.layout().byId.get("icon:held")?.item === "stone sword",
      ),
  );
  await host.keyboard.down("l");
  await host.keyboard.down("Space");
  await waitFor(
    host,
    () =>
      readWorld(
        host,
        (w) =>
          w.scene.swordAim?.startTick != null && w.scene.swordAim.octant === 0,
      ),
  );
  await readWorld(host, async (w) => {
    const start = w.scene.swordAim!.startTick!;
    while (w.scene.world.tick - start < 12) {
      await new Promise(requestAnimationFrame);
    }
    document.dispatchEvent(
      new KeyboardEvent("keyup", { code: "Space", key: " " }),
    );
  });
  await host.keyboard.up("l");
  await waitFor(
    host,
    () =>
      readWorld(
        host,
        (w) =>
          w.scene.swings?.some((swing) =>
            swing.id === w.scene.localId && swing.octant === 0 && swing.timed
          ) === true,
      ),
    { message: "host started an eastward timed swing", maxTicks: 30 },
  );
  await guest.bringToFront();

  const status = () =>
    readWorld(guest, (w) => {
      const player = w.scene.world.players[w.scene.localId];
      return {
        x: player.x,
        health: player.health,
        stunUntil: player.stunUntil,
        tick: w.scene.world.tick,
      };
    });
  await waitFor(guest, async () => (await status()).health === 4);
  const knockedBack = await status();
  expect(knockedBack.x).toBeCloseTo(16.3);
  expect(knockedBack.stunUntil!).toBeGreaterThan(knockedBack.tick);
  await guest.keyboard.down("d");
  await waitTicks(guest, 3);
  expect((await status()).x).toBe(knockedBack.x);
  await waitFor(guest, async () => (await status()).x > knockedBack.x + 0.05);
  await guest.keyboard.up("d");
});
