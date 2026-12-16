import { openWorld, placePlayer, readWorld } from "./world.ts";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { waitFor, waitTicks } from "./time.ts";
import { ready, say, sprintState, uiCenter, uiRect } from "./ui.ts";

const sprintChips = (page: Page) =>
  readWorld(page, (w) => w.renderStats()?.sprintChips ?? 0);

test("a sprinting guest kicks up pebbles that both tabs can see and disable locally", async ({ page: host, context }) => {
  await openWorld(host, "/?harness=1&world=32", { npc: false });
  await ready(host);
  await readWorld(host, (w) =>
    w.edit({
      tiles: [{
        bounds: { minX: 3, maxX: 13, minY: 5, maxY: 7, minZ: 1, maxZ: 1 },
        material: 1,
      }],
    }));
  await placePlayer(host, 4, 5);
  const guest = await context.newPage();
  const session = await readWorld(host, (w) => w.scene.sessionId);
  await openWorld(guest, `/join/${session}?harness=1`);
  await ready(guest);
  await expect.poll(() => readWorld(guest, (w) => w.scene.localId)).toMatch(
    /^peer-/,
  );
  const id = await readWorld(guest, (w) => w.scene.localId);
  await placePlayer(host, 3, 7, 1, id);
  await waitFor(
    guest,
    () =>
      readWorld(guest, (w) => w.scene.world.players[w.scene.localId]?.y === 7),
    { message: "guest received its sprint starting tile" },
  );
  await guest.keyboard.down("d");
  await waitTicks(guest, 4);
  expect(await sprintChips(guest)).toBe(0);
  await guest.keyboard.down("ShiftLeft");
  await waitFor(guest, async () => await sprintChips(guest) > 0, {
    message: "the guest draws its own sprint pebbles",
  });
  await waitFor(
    host,
    () =>
      readWorld(host, (w, id) =>
        w.scene.world.players[id].x > 5 &&
        (w.renderStats()?.sprintChips ?? 0) > 0, id),
    {
      message: "the host draws the guest's sprint pebbles on the clear lane",
    },
  );
  await evidenceShot(host, "guest-sprint-pebbles", false);
  await say(host, "/particles off");
  await waitFor(host, async () => await sprintChips(host) === 0);
  expect(await sprintChips(guest)).toBeGreaterThan(0);
  await guest.keyboard.up("ShiftLeft");
  await guest.keyboard.up("d");
  await waitFor(guest, async () => await sprintChips(guest) === 0);
});

test.describe("phone sprint button", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });

  test("holding sprint and the joystick together works in either order", async ({ page, context }) => {
    await openWorld(page, "/?harness=1&world=32");
    await ready(page);
    const sprint = await uiCenter(page, "btn:sprint");
    const stick = await uiCenter(page, "stick:move");
    const cdp = await context.newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: {
      x: number;
      y: number;
      id: number;
    }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    for (const sprintFirst of [true, false]) {
      const button = { ...sprint, id: 1 };
      const origin = { ...stick, id: 2 };
      await touch("touchStart", [sprintFirst ? button : origin]);
      await waitTicks(page, 5);
      const before = (await sprintState(page)).stamina;
      await touch("touchStart", [button, origin]);
      await touch("touchMove", [button, { ...origin, x: origin.x + 54 }]);
      await waitFor(page, async () => {
        const state = await sprintState(page);
        return state.on && state.stamina < before - 0.04;
      }, { maxTicks: 22 });
      expect((await sprintState(page)).locked).toBe(false);
      expect(await readWorld(page, (w) => w.scene.touchGesture)).toBe(false);
      await touch("touchEnd", []);
      await waitFor(page, async () => !(await sprintState(page)).on);
    }
  });

  test("double tap locks sprint and exhaustion clears the lock until full recovery", async ({ page, context }) => {
    await openWorld(page, "/?harness=1&world=32");
    await ready(page);
    await placePlayer(page, 3, 7, 1);
    const cdp = await context.newCDPSession(page);
    const button = await uiCenter(page, "btn:sprint");
    const tapAt = 1_900_000_000;
    for (let i = 0; i < 2; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ ...button, id: 1 }],
        timestamp: tapAt + i * 0.14,
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
        timestamp: tapAt + i * 0.14 + 0.045,
      });
    }
    await waitFor(page, async () => (await sprintState(page)).locked, {
      message: "mobile sprint lock",
    });
    await waitTicks(page, 5);
    expect((await sprintState(page)).stamina).toBe(1);
    await evidenceShot(page, "sprint-mobile-locked");
    await page.keyboard.down("d");
    await waitFor(page, async () => (await sprintState(page)).recovering, {
      maxTicks: 130,
    });
    const exhausted = await sprintState(page);
    expect(exhausted.on).toBe(false);
    expect(exhausted.locked).toBe(false);
    expect(exhausted.stamina).toBeLessThan(0.1);
    await page.keyboard.up("d");
    await page.keyboard.press("ShiftLeft");
    await waitTicks(page, 40);
    await evidenceShot(page, "sprint-recovering");
    expect((await sprintState(page)).recovering).toBe(true);
    await waitFor(page, async () => !(await sprintState(page)).recovering, {
      maxTicks: 94,
    });
    expect(await sprintState(page)).toEqual({
      stamina: 1,
      on: false,
      locked: false,
      recovering: false,
    });
  });
});

test("left Shift holds sprint, double tap locks it, and idling restores stamina while locked", async ({ page }) => {
  await openWorld(page, "/?harness=1&world=32");
  await ready(page);
  const button = await uiRect(page, "btn:sprint");
  const item = await uiRect(page, "icon:held");
  expect(button.y + button.h).toBeLessThan(item.y);
  expect(await readWorld(page, (w) => w.scene.staminaDisplay)).toBeUndefined();
  await page.keyboard.down("ShiftLeft");
  await waitFor(page, async () => (await sprintState(page)).on);
  await page.keyboard.down("d");
  await waitFor(page, async () => (await sprintState(page)).stamina < 0.9, {
    maxTicks: 25,
  });
  expect(await readWorld(page, (w) => w.scene.staminaDisplay?.draining))
    .toBe(true);
  expect(
    await readWorld(page, (w) => w.ui.layout().byId.get("btn:sprint")?.fill),
  )
    .toBeUndefined();
  await evidenceShot(page, "sprint-draining", false);
  await page.keyboard.up("d");
  await page.keyboard.up("ShiftLeft");
  await waitFor(page, async () => !(await sprintState(page)).on);
  await waitTicks(page, 7); // Stop the release from counting as the first tap.
  await page.keyboard.press("ShiftLeft");
  await page.keyboard.press("ShiftLeft");
  await waitFor(page, async () => (await sprintState(page)).locked);
  await page.keyboard.down("d");
  await waitFor(page, async () => (await sprintState(page)).stamina < 0.85);
  await page.keyboard.up("d");
  const low = (await sprintState(page)).stamina;
  await waitFor(
    page,
    async () => (await sprintState(page)).stamina > low + 0.08,
  );
  expect((await sprintState(page)).locked).toBe(true);
  expect(await readWorld(page, (w) => w.scene.staminaDisplay?.draining))
    .toBe(false);
  await evidenceShot(page, "sprint-keyboard-locked");
});
