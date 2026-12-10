// Build the item sprite sheet `public/assets/items.png` and the breaking
// decal sheet `public/assets/cracks.png`.
//
// bun scripts/make-item-sheet.ts
//
// The sheet is one column of 16×16 frames, in the order of `ITEM_KINDS` in
// src/shared/items.js: stone, coal, iron ore, gold ore, lapis, redstone,
// diamond, emerald, coin, pickaxe, stone sword. Most frames come from the Excalibur
// resource pack in art/excalibur/item/ (see the README's credits); the coin is
// the emerald with its hue turned to gold. The decal sheet is one column of
// Excalibur's ten destroy stages, art/excalibur/block/destroy_stage_0-9.png.
// Needs ImageMagick (`magick`).

import { runCommand } from "./run-command.ts";
import { ITEM_KINDS } from "../src/shared/items.js";

const SIZE = 16;
const FRAMES = ITEM_KINDS.length;
/** RGBA pixels of the whole sheet. */
const sheet = new Uint8Array(SIZE * SIZE * FRAMES * 4);

const frameOf = (kind: string) =>
  ITEM_KINDS.find((info) => info.kind === kind)!.frame;

/**
 * Excalibur item textures for each item kind. `stone_block.png` is a 16×16
 * isometric cube rendered from Excalibur's stone block, shaded and outlined.
 */
const EXCALIBUR_ITEMS: Record<string, string> = {
  "stone": "stone_block.png",
  "coal": "coal.png",
  "iron ore": "raw_iron.png",
  "gold ore": "raw_gold.png",
  "lapis": "lapis_lazuli.png",
  "redstone": "redstone.png",
  "diamond": "diamond.png",
  "emerald": "emerald.png",
  "pickaxe": "stone_pickaxe.png",
};
/** Paste an art file into a kind's frame. */
async function paste(kind: string, file: string, extra: string[] = []) {
  const read = await runCommand("magick", [
    file,
    ...extra,
    "-depth",
    "8",
    "rgba:-",
  ], { stdout: "pipe" });
  if (!read.success) throw new Error(`magick failed on ${file}`);
  sheet.set(read.stdout, frameOf(kind) * SIZE * SIZE * 4);
}
for (const [kind, file] of Object.entries(EXCALIBUR_ITEMS)) {
  await paste(kind, `art/excalibur/item/${file}`);
}
// The coin for now: the emerald, its hue turned to gold.
await paste("coin", "art/excalibur/item/emerald.png", [
  "-modulate",
  "115,120,50",
]);
await paste("stone sword", "art/items/stone_sword.png");

const status = await runCommand("magick", [
  "-size",
  `${SIZE}x${SIZE * FRAMES}`,
  "-depth",
  "8",
  "rgba:-",
  "public/assets/items.png",
], { input: sheet });
if (!status.success) throw new Error("magick failed");
console.log(`Wrote public/assets/items.png (${FRAMES} frames)`);

const stages = Array.from(
  { length: 10 },
  (_, n) => `art/excalibur/block/destroy_stage_${n}.png`,
);
const cracks = await runCommand("magick", [
  ...stages,
  "-background",
  "none",
  "-append",
  "+repage",
  "-depth",
  "8",
  "rgba:-",
], { stdout: "pipe" });
if (!cracks.success) throw new Error("magick failed on the destroy stages");

// Bake the cracks as black at varying opacities so they darken the stone below.
const mask = cracks.stdout;
for (let offset = 0; offset < mask.length; offset += 4) {
  mask[offset + 3] = Math.round(mask[offset + 3] * (1 - mask[offset] / 255));
  mask[offset] = mask[offset + 1] = mask[offset + 2] = 0;
}
const crackSheet = await runCommand("magick", [
  "-size",
  `${SIZE}x${SIZE * stages.length}`,
  "-depth",
  "8",
  "rgba:-",
  "PNG32:public/assets/cracks.png",
], { input: mask });
if (!crackSheet.success) {
  throw new Error("magick failed to write the crack mask");
}
console.log("Wrote public/assets/cracks.png (10 frames)");
