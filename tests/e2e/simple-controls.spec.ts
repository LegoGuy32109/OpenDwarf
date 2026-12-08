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

test("stone palette applies to rendered terrain, exports and resets on reload", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openWorld(page, "/?harness=1");
  await ready(page);
  const canvas = page.locator("#world");
  const before = await canvas.screenshot();
  await evidenceShot(page, "simple-stone-before");
  await say(page, "/palette");
  const dialog = page.getByRole("dialog", { name: "Stone palette" });
  const color = dialog.getByLabel("Shade color");
  await expect(dialog).toBeVisible();
  const original = await color.inputValue();
  await color.fill("#309060");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();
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
  await expect(color).toHaveValue(original);
});
