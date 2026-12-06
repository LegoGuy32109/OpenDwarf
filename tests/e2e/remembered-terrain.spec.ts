import { expect, test } from "./fixtures.ts";
import { openWorld, readWorld } from "./world.ts";
import { ready } from "./ui.ts";
import { evidenceShot } from "./evidence.ts";

test("remembered terrain preserves floor shading with a soft parchment tint", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 540 });
  await openWorld(page, "/?harness=1");
  await ready(page);
  const pixels = await readWorld(page, async (api) => {
    const { createRenderer } = await import("../../src/client/render.js");
    const { createVisibility } = await import("../../src/shared/visibility.js");
    const canvas = document.createElement("canvas");
    canvas.style.cssText =
      "position:fixed;inset:0;width:640px;height:480px;opacity:0";
    document.body.append(canvas);
    const renderer = await createRenderer(canvas);
    await renderer.ready;
    const gl = canvas.getContext("webgl2")!;
    const visibility = createVisibility();
    const preview = document.createElement("canvas");
    preview.width = 640;
    preview.height = 540;
    preview.style.cssText =
      "position:fixed;inset:0;width:640px;height:540px;z-index:99999";
    const context = preview.getContext("2d")!;
    context.fillStyle = "#17191c";
    context.fillRect(0, 0, 640, 540);
    context.font = "16px monospace";
    context.imageSmoothingEnabled = false;
    const scene = {
      ...api.scene,
      ui: undefined,
      visibility,
      viewMode: "entity" as const,
      zoom: 2,
      camera: { x: 10.5 * 64, y: 10.5 * 64 },
    };
    const samples: number[][] = [];
    for (
      const [index, label] of [
        "Visible wall",
        "Visible floor",
        "Remembered wall",
        "Remembered floor",
      ].entries()
    ) {
      visibility.visible.clear();
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const key = `${x},${y},1`;
          visibility.memory.add(key);
          if (index < 2) visibility.visible.add(key);
        }
      }
      api.edit({
        tiles: [{
          bounds: { minX: 10, maxX: 10, minY: 10, maxY: 10, minZ: 1, maxZ: 1 },
          material: index % 2 ? api.materials.OPEN : api.materials.STONE,
        }],
      });
      renderer.render(scene, 0);
      const pixel = new Uint8Array(4);
      gl.readPixels(
        canvas.width / 2,
        canvas.height / 2,
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        pixel,
      );
      samples.push(Array.from(pixel));
      const x = index % 2 * 320, y = Math.floor(index / 2) * 270;
      context.fillStyle = "#eeeeee";
      context.fillText(label, x + 12, y + 21);
      context.drawImage(canvas, x, y + 30, 320, 240);
    }
    document.body.append(preview);
    return samples;
  });
  const [wall, floor, rememberedWall, rememberedFloor] = pixels;
  for (let channel = 0; channel < 3; channel++) {
    expect(wall[channel]).toBeGreaterThan(20);
    expect(floor[channel] / wall[channel]).toBeGreaterThan(0.58);
    expect(floor[channel] / wall[channel]).toBeLessThan(0.66);
    expect(rememberedFloor[channel] / rememberedWall[channel]).toBeGreaterThan(
      0.58,
    );
    expect(rememberedFloor[channel] / rememberedWall[channel]).toBeLessThan(
      0.66,
    );
    const expected = [1, 0.95, 0.78][channel];
    expect(rememberedWall[channel] / wall[channel]).toBeGreaterThan(
      expected - 0.04,
    );
    expect(rememberedWall[channel] / wall[channel]).toBeLessThan(
      expected + 0.04,
    );
  }
  // Memory must read as warm parchment, not only a darker neutral texture.
  expect(rememberedWall[0] / wall[0] - rememberedWall[2] / wall[2])
    .toBeGreaterThan(0.15);
  await evidenceShot(page, "remembered-floor-wall-shading");
});
