import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { waitFor, waitTicks } from "./time.ts";
import { ready, say } from "./ui.ts";
import {
  dropItems,
  openWorld,
  placePlayer,
  readWorld,
  setTile,
} from "./world.ts";

test("walking mines a contacted wall and release cancels before it breaks", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await placePlayer(page, 6, 6, 1);
  await readWorld(page, (w) =>
    w.edit({
      tiles: [{
        bounds: { minX: 7, maxX: 7, minY: 6, maxY: 6, minZ: 1, maxZ: 1 },
        material: 3,
      }],
    }));
  const mining = () =>
    readWorld(
      page,
      (w) =>
        w.scene.mining?.some((entry) => entry.x === 7 && entry.y === 6) ??
          false,
    );
  const block = () =>
    readWorld(page, (w) => w.materials.readTile(w.scene.world, 7, 6, 1));
  expect(await mining()).toBe(false);
  await page.keyboard.down("d");
  await waitFor(page, mining, { maxTicks: 10 });
  await page.keyboard.up("d");
  await waitFor(page, async () => !await mining(), { maxTicks: 8 });
  await waitTicks(page, 22);
  expect(await block()).toBe(3);
  await page.keyboard.down("d");
  await waitFor(page, mining, { maxTicks: 10 });
  await evidenceShot(page, "simple-walk-to-mine");
  await waitFor(page, async () => await block() === 1, { maxTicks: 60 });
  await page.keyboard.up("d");
});

test("turning diagonally keeps mining the same tile while it blocks movement", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await placePlayer(page, 6, 6.245, 1);
  await setTile(page, 7, 6, 1, 3);
  await setTile(page, 6, 7, 1, 2);
  await setTile(page, 7, 7, 1, 1);
  const progress = () =>
    readWorld(
      page,
      (w) =>
        w.scene.mining?.find((item) => item.x === 7 && item.y === 6)
          ?.progress ?? 0,
    );
  await page.keyboard.down("d");
  await waitFor(page, async () => await progress() >= 0.3, { maxTicks: 25 });
  await page.keyboard.down("s");
  await waitTicks(page, 4);
  expect(await progress()).toBeGreaterThan(0.3);
  await evidenceShot(page, "simple-diagonal-mining");
  await waitFor(
    page,
    () =>
      readWorld(
        page,
        (w) => w.materials.readTile(w.scene.world, 7, 6, 1) === 1,
      ),
    { maxTicks: 35 },
  );
  await page.keyboard.up("s");
  await page.keyboard.up("d");
});

test("a guest automatically collects all stacks when its footprint overlaps the drop", async ({ page: host, browser }) => {
  const guest = await browser.newPage();
  try {
    await openWorld(host, "/?harness=1");
    await ready(host);
    const session = await readWorld(host, (w) => w.scene.sessionId);
    await openWorld(guest, `/join/${session}?harness=1`);
    await ready(guest);
    await waitFor(
      guest,
      () => readWorld(guest, (w) => w.scene.localId.startsWith("peer-")),
    );
    const id = await readWorld(guest, (w) => w.scene.localId);
    await waitFor(
      host,
      () =>
        readWorld(host, (w, playerId) => !!w.scene.world.players[playerId], id),
    );
    const spawn = await readWorld(host, (w, playerId) => {
      const { x, y } = w.scene.world.players[playerId];
      return { x, y };
    }, id);
    const at = { x: Math.round(spawn.x) + 1, y: Math.round(spawn.y) };
    await dropItems(host, at.x, at.y, "coal", 2);
    await dropItems(host, at.x, at.y, "coin", 3);
    await waitFor(
      guest,
      () =>
        readWorld(
          guest,
          (w, tile) =>
            w.scene.items?.some((drop) =>
              drop.x === tile.x && drop.y === tile.y && drop.stacks.length === 2
            ) === true,
          at,
        ),
    );
    const inventory = () => readWorld(guest, (w) => w.scene.inventory);
    expect(await inventory()).toEqual([{ kind: "pickaxe", count: 1 }]);
    await guest.bringToFront();
    await guest.keyboard.down("d");
    await waitFor(guest, async () => (await inventory()).length === 3);
    await guest.keyboard.up("d");
    expect(await inventory()).toEqual([
      { kind: "pickaxe", count: 1 },
      { kind: "coal", count: 2 },
      { kind: "coin", count: 3 },
    ]);
    expect(
      await readWorld(
        guest,
        (w, tile) =>
          w.scene.items?.some((drop) => drop.x === tile.x && drop.y === tile.y),
        at,
      ),
    ).toBe(false);
    await evidenceShot(guest, "simple-automatic-pickup");
  } finally {
    await guest.close();
  }
});

test("stone palette previews each texture, applies in place, exports and resets on reload", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openWorld(page, "/?harness=1");
  await ready(page);
  const canvas = page.locator("#world");
  const before = await canvas.screenshot();
  await evidenceShot(page, "simple-stone-before");
  await say(page, "/palette");
  const dialog = page.getByRole("dialog", { name: "Stone palette" });
  const red = dialog.getByRole("spinbutton", { name: "Red" });
  const green = dialog.getByRole("spinbutton", { name: "Green" });
  const blue = dialog.getByRole("spinbutton", { name: "Blue" });
  const texture = dialog.getByRole("combobox", { name: "Preview texture" });
  const apply = dialog.getByRole("button", { name: "Apply" });
  const preview = dialog.locator("canvas");
  const pixels = () =>
    preview.evaluate((tile: HTMLCanvasElement) => tile.toDataURL());
  await expect(dialog).toBeVisible();
  await expect(texture).toHaveValue("0");
  await expect(red).toHaveValue("60");
  await expect(green).toHaveValue("51");
  await expect(blue).toHaveValue("44");
  const stone = await pixels();
  await red.fill("256");
  await expect(apply).toBeDisabled();
  expect(await pixels()).toBe(stone);
  await red.fill("48");
  await green.fill("144");
  await blue.fill("96");
  await expect(apply).toBeEnabled();
  const editedStone = await pixels();
  expect(editedStone).not.toBe(stone);
  const textures = new Set([editedStone]);
  for (const label of ["Andesite", "Diorite", "Granite"]) {
    await texture.selectOption({ label });
    textures.add(await pixels());
  }
  expect(textures.size).toBe(4);
  await texture.selectOption({ label: "Stone" });
  expect(await pixels()).toBe(editedStone);
  await apply.click();
  await expect(dialog).toBeVisible();
  await evidenceShot(page, "simple-palette-editor");
  await dialog.getByRole("button", { name: "Close" }).click();
  expect(await canvas.screenshot()).not.toEqual(before);
  await evidenceShot(page, "simple-stone-after");
  await say(page, "/palette export");
  await expect.poll(() =>
    page.evaluate(async () => {
      const copied = await navigator.clipboard.readText();
      return copied ? JSON.parse(copied).shades[0] : null;
    })
  ).toEqual([48, 144, 96]);
  await page.reload();
  await ready(page);
  await say(page, "/palette");
  await expect(red).toHaveValue("60");
  expect(await pixels()).toBe(stone);
});

test("stone palette previews imported masonry and applies a source ramp to a different texture", async ({ page }) => {
  await openWorld(page, "/?harness=1");
  await ready(page);
  await say(page, "/palette");
  const dialog = page.getByRole("dialog", { name: "Stone palette" });
  const preview = dialog.locator("canvas");
  const texture = dialog.getByRole("combobox", { name: "Preview texture" });
  const preset = dialog.getByRole("combobox", { name: "Palette preset" });
  const pixels = () =>
    preview.evaluate((canvas) => {
      const ctx = (canvas as HTMLCanvasElement).getContext("2d")!;
      return Array.from(ctx.getImageData(0, 0, 16, 16).data);
    });

  await expect(texture.locator("option")).toHaveCount(47);
  await expect(preset.locator("option")).toHaveCount(44);
  await expect(dialog.locator('option[value="button_blackstone"]')).toHaveCount(
    0,
  );
  await texture.selectOption("chiseled_red_sandstone");
  const stone = await pixels();
  expect(stone[3]).toBe(255);
  await preset.selectOption("gilded_blackstone");
  expect(await pixels()).not.toEqual(stone);
  await expect(texture).toHaveValue("chiseled_red_sandstone");
  await evidenceShot(page, "masonry-source-palette");
});
