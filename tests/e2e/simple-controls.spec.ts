import { expect, test } from "./fixtures.ts";
import { evidenceShot } from "./evidence.ts";
import { waitFor, waitTicks } from "./time.ts";
import { ready, say } from "./ui.ts";
import { openWorld, placePlayer, readWorld } from "./world.ts";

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
  await page.keyboard.down("f");
  await waitFor(page, mining, { maxTicks: 10 });
  await page.keyboard.up("f");
  await waitFor(page, async () => !await mining(), { maxTicks: 8 });
  await waitTicks(page, 22);
  expect(await block()).toBe(3);
  await page.keyboard.down("f");
  await waitFor(page, mining, { maxTicks: 10 });
  await evidenceShot(page, "simple-walk-to-mine");
  await waitFor(page, async () => await block() === 1, { maxTicks: 60 });
  await page.keyboard.up("f");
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
  await expect(red).toHaveValue("79");
  await expect(green).toHaveValue("67");
  await expect(blue).toHaveValue("57");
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
  await expect(red).toHaveValue("79");
  expect(await pixels()).toBe(stone);
});
