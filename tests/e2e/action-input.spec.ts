import { COBBLESTONE } from "../../src/shared/materials.js";
import { expect, test } from "./fixtures.ts";
import type { Page } from "@playwright/test";
import {
  facePlayer,
  openWorld,
  placePlayer,
  readWorld,
  setTile,
} from "./world.ts";
import { ready, uiCenter } from "./ui.ts";
import { waitFor, waitFrames, waitTicks } from "./time.ts";
import { evidenceShot } from "./evidence.ts";

async function equip(page: Page, kind: string) {
  await readWorld(page, (world, kind) => {
    world.edit({
      players: [{
        id: world.scene.localId,
        inventory: [{ kind, count: 8 }],
        held: kind,
      }],
    });
  }, kind);
  await waitFrames(page);
}
const gesture = (page: Page) =>
  readWorld(page, (w) => ({ ...w.scene.actionGesture }));
const inventory = (page: Page, kind: string) =>
  readWorld(
    page,
    (w, kind) => w.scene.inventory.find((s) => s.kind === kind)?.count ?? 0,
    kind,
  );
async function setup(page: Page, gamepad = false) {
  await openWorld(page, `/?harness=1${gamepad ? "&gamepad-debug=1" : ""}`);
  await ready(page);
  await placePlayer(page, 6, 6, 1);
  await waitFrames(page);
}

test("keyboard stone taps place once and focus changes cancel aim", async ({ page }) => {
  await setup(page);
  await facePlayer(page, 0, 1);
  await setTile(page, 6, 7, 1, 1);
  await setTile(page, 7, 6, 1, 1);
  await equip(page, "stone");
  const start = await inventory(page, "stone");
  await page.keyboard.down("l");
  await waitFor(page, () =>
    readWorld(page, (w) =>
      w.scene.tileAim?.x === 7 &&
      w.scene.tileAim.y === 6 && w.scene.tileAimMarker === true));
  expect(await inventory(page, "stone")).toBe(start);
  await page.keyboard.down("Space");
  await waitFor(page, async () => await inventory(page, "stone") === start - 1);
  expect(
    await readWorld(page, (w) => w.materials.readTile(w.scene.world, 7, 6, 1)),
  ).toBe(COBBLESTONE);
  expect(await readWorld(page, (w) => w.scene.tileAimMarker)).toBe(false);
  await page.keyboard.up("Space");
  await waitFor(
    page,
    () => readWorld(page, (w) => w.scene.tileAimMarker === true),
  );
  await page.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
  await page.keyboard.up("l");
  await waitFor(page, () => readWorld(page, (w) => w.scene.tileAim === null));
  expect(await inventory(page, "stone")).toBe(start - 1);
  await evidenceShot(page, "simple-keyboard-tap-with-stone");
});

test("the blocked placement square draws over an overlapping shopkeeper sprite", async ({ page }) => {
  await openWorld(page, "/?harness=1&layout=room", { trader: true });
  await ready(page);
  await placePlayer(page, 15, 12, 1);
  await placePlayer(page, 16.45, 12.45, 1, "npc-ulgar");
  await equip(page, "stone");
  await page.keyboard.down("l");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) =>
          w.scene.tileAimMarker === true && w.scene.tileAim?.x === 16 &&
          w.scene.tileAim.y === 12,
      ),
  );
  expect(await readWorld(page, (w) => w.cursor()?.preview)).not.toBe("place");
  await evidenceShot(page, "placement-marker-over-shopkeeper");
  const overlap = await readWorld(page, async (w) => {
    const { createRenderer } = await import("../../src/client/render.js");
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;width:320px;height:240px;opacity:0";
    document.body.append(canvas);
    const renderer = await createRenderer(canvas);
    await renderer.ready;
    const gl = canvas.getContext("webgl2")!;
    const scene = {
      ...w.scene,
      camera: { x: 16.5 * 64, y: 12.5 * 64 },
      ui: undefined,
      zoom: 1,
    };
    const capture = (options: typeof scene) => {
      renderer.render(options, 0);
      const pixels = new Uint8Array(64 * 64 * 4);
      gl.readPixels(
        canvas.width / 2 - 32,
        canvas.height / 2 - 32,
        64,
        64,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixels,
      );
      return pixels;
    };
    const withMarker = capture(scene);
    const withoutMarker = capture({ ...scene, tileAimMarker: false });
    const players = { ...scene.world.players };
    delete players["npc-ulgar"];
    const floor = capture({
      ...scene,
      tileAimMarker: false,
      world: { ...scene.world, players },
    });
    canvas.remove();
    let count = 0;
    for (let i = 0; i < floor.length; i += 4) {
      const sprite = Math.abs(withoutMarker[i] - floor[i]) +
        Math.abs(withoutMarker[i + 1] - floor[i + 1]) +
        Math.abs(withoutMarker[i + 2] - floor[i + 2]);
      const marker = Math.abs(withMarker[i] - withoutMarker[i]) +
        Math.abs(withMarker[i + 1] - withoutMarker[i + 1]) +
        Math.abs(withMarker[i + 2] - withoutMarker[i + 2]);
      if (sprite > 20 && marker > 20) count++;
    }
    return count;
  });
  expect(overlap).toBeGreaterThan(0);
  await page.keyboard.up("l");
});

test("keyboard aim is temporary, independent of walking, and cancels at neutral", async ({ page }) => {
  await setup(page);
  await equip(page, "coin");
  await page.keyboard.down("Space");
  await page.keyboard.down("i");
  await page.keyboard.down("s");
  await waitTicks(page, 2);
  expect(await readWorld(page, (w) => ({ ...w.scene.aim }))).toEqual({
    x: 0,
    y: -1,
  });
  expect((await gesture(page)).aiming).toBe(true);
  expect(await readWorld(page, (w) => w.scene.world.players[w.scene.localId].y))
    .toBeGreaterThan(6);
  await page.keyboard.up("i");
  await waitFrames(page);
  expect((await gesture(page)).everAimed).toBe(true);
  expect((await gesture(page)).aiming).toBe(false);
  await page.keyboard.up("Space");
  await waitFrames(page);
  expect(await readWorld(page, (w) => ({ ...w.scene.aim }))).toEqual({
    x: 0,
    y: 1,
  });
  expect(await inventory(page, "coin")).toBe(8);
  await page.keyboard.up("s");
});

test("gamepad ZR arms, right stick aims, neutral cancels, disconnect interrupts", async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      index: 0,
      mapping: "standard",
      id: "Input test pad",
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => pad.connected ? [pad] : [],
    });
    Object.assign(globalThis, { __inputPad: pad });
  });
  await setup(page, true);
  await equip(page, "coin");
  const pad = async (
    change: { down?: boolean; aim?: number; connected?: boolean; id?: string },
  ) => {
    await page.evaluate((change) => {
      const p = (globalThis as unknown as {
        __inputPad: {
          connected: boolean;
          id: string;
          axes: number[];
          buttons: { pressed: boolean }[];
        };
      }).__inputPad;
      if (change.id !== undefined) p.id = change.id;
      if (change.down !== undefined) p.buttons[7].pressed = change.down;
      if (change.aim !== undefined) p.axes[3] = change.aim;
      if (change.connected !== undefined) p.connected = change.connected;
    }, change);
    await waitFrames(page, 3);
  };
  await pad({ down: true, aim: -1 });
  expect((await gesture(page)).aiming).toBe(true);
  await pad({ aim: 0 });
  expect((await gesture(page)).everAimed).toBe(true);
  await pad({ down: false });
  expect(await inventory(page, "coin")).toBe(8);
  await pad({ down: true, aim: -1 });
  await pad({ connected: false });
  expect((await gesture(page)).down).toBe(false);
  await pad({ connected: true });
  expect((await gesture(page)).down).toBe(false);
  await pad({ down: false });
  expect(await inventory(page, "coin")).toBe(8);
  await pad({ down: true, aim: -1 });
  expect((await gesture(page)).aiming).toBe(true);
  await pad({ down: false });
  await waitTicks(page, 2);
  expect(await inventory(page, "coin")).toBe(7);
  await pad({ down: true, aim: -1 });
  await pad({ id: "Replacement test pad" });
  expect((await gesture(page)).down).toBe(false);
  await pad({ down: false });
  expect(await inventory(page, "coin")).toBe(7);
  await pad({ down: true });
  expect((await gesture(page)).down).toBe(true);
  await pad({ down: false });
  await waitTicks(page, 2);
  expect(await inventory(page, "coin")).toBe(6);
  const z = await readWorld(page, (w) => w.scene.viewZ);
  await page.keyboard.press("e");
  await page.keyboard.press("v");
  expect(await readWorld(page, (w) => w.scene.viewZ)).toBe(z);
});

test.describe("touch", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  test("moving and drag-to-throw coexist with two fingers", async ({ page, context }) => {
    await setup(page);
    await equip(page, "coin");
    const move = await uiCenter(page, "stick:move");
    const action = await uiCenter(page, "btn:interact");
    const cdp = await context.newCDPSession(page);
    const finger = (id: number, x: number, y: number) => ({ id, x, y });
    const left = finger(1, move.x, move.y + 30);
    const right = finger(2, action.x, action.y);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [left],
    });
    left.y += 30;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [left],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [left, right],
    });
    await waitTicks(page, 2);
    expect((await gesture(page)).down).toBe(true);
    expect(await inventory(page, "coin")).toBe(8);
    await waitFor(
      page,
      async () =>
        await readWorld(page, (w) => w.scene.world.players[w.scene.localId].y) >
          6,
      { maxTicks: 20, message: "touch movement" },
    );
    right.x -= 32;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [left, right],
    });
    await waitFor(page, async () => (await gesture(page)).aiming === true);
    await evidenceShot(page, "simple-touch-yellow-aim");
    // CDP ends the supplied pointer: lift action while movement stays held.
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [right],
    });
    await waitTicks(page, 2);
    expect(await inventory(page, "coin")).toBe(7);
    expect((await gesture(page)).down).toBe(false);
    expect(await readWorld(page, (w) => w.ui.state.sticks.move.active)).toBe(
      true,
    );
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await waitTicks(page, 2);
    expect(await inventory(page, "coin")).toBe(7);
    await page.touchscreen.tap(
      ...Object.values(await uiCenter(page, "btn:bag")) as [number, number],
    );
    await expect.poll(() =>
      readWorld(page, (w) => w.ui.layout().byId.has("btn:bag-close"))
    ).toBe(true);
    await evidenceShot(page, "simple-touch-bag");
    await cdp.detach();
  });

  test("stone drag highlights the square guide and places the previewed tile", async ({ page, context }) => {
    await setup(page);
    await equip(page, "stone");
    await setTile(page, 7, 6, 1, 1);
    const action = await uiCenter(page, "btn:interact");
    const cdp = await context.newCDPSession(page);
    const east = { x: action.x + 45, y: action.y };
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [action],
    });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [east],
    });
    await waitFor(
      page,
      () =>
        readWorld(
          page,
          (w) =>
            w.scene.tileAim?.x === 7 && w.scene.tileAim.y === 6 &&
            w.scene.ui?.state.touchActionGuide?.square === true &&
            w.scene.ui.state.touchActionGuide.octant === 0 &&
            w.cursor()?.preview === "place",
        ),
    );
    expect(await inventory(page, "stone")).toBe(8);
    await evidenceShot(page, "simple-touch-stone-placement-preview");
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await waitFor(
      page,
      () =>
        readWorld(
          page,
          (w, material) =>
            w.materials.readTile(w.scene.world, 7, 6, 1) === material,
          COBBLESTONE,
        ),
    );
    expect(await inventory(page, "stone")).toBe(7);
    expect(await readWorld(page, (w) => w.scene.world.throws ?? [])).toEqual(
      [],
    );
  });
});
