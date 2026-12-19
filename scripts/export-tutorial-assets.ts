// Export editable masonry tiles and exact decal role bytes for the tutorial.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "./run-command.ts";
import {
  parseArrowMask,
  recolorArrowMask,
} from "../src/shared/arrow-palette.js";

async function run(command: string, args: string[]) {
  const result = await runCommand(command, args);
  if (!result.success) throw new Error(new TextDecoder().decode(result.stderr));
  return result.stdout;
}

const art = "art/tutorial-dungeon";
const assets = "public/assets/tutorial";
const work = await mkdtemp(join(tmpdir(), "od-tutorial-"));
try {
  // Frame order is shared with the tutorial renderer.
  const tiles = [
    "polished_blackstone",
    "polished_blackstone_bricks",
    "blackstone_top",
    "nether_bricks",
    "cracked_nether_bricks",
    "red_nether_bricks",
    "nether_brick_slab",
    "chiseled_polished_blackstone",
    "chiseled_nether_bricks",
  ];
  const files = await Promise.all(tiles.map(async (tile) => {
    const file = join(work, tile + ".png");
    await run("aseprite", [
      "-b",
      `art/excalibur/masonry/tiles/${tile}.ase`,
      "--save-as",
      file,
    ]);
    return file;
  }));
  await run("magick", [...files, "-append", `${assets}/masonry.png`]);
  await run("aseprite", [
    "-b",
    `${art}/stone-stairs.ase`,
    "--save-as",
    `${assets}/stone-stairs.png`,
  ]);
  const letters = `${art}/letter-mask.png`;
  const dimensions = new TextDecoder().decode(
    await run("magick", ["identify", "-format", "%wx%h", letters]),
  );
  if (dimensions !== "128x64") throw new Error("Expected an 8×4 letter atlas");
  const chevrons = join(work, "chevrons.png");
  const source = `${art}/chevron-mask.png`;
  // Put the east-facing single and double chevrons after the four letter rows.
  await run("magick", [
    "(",
    source,
    "-crop",
    "16x16+0+16",
    "+repage",
    ")",
    "(",
    source,
    "-crop",
    "16x16+0+0",
    "+repage",
    ")",
    "+append",
    "-background",
    "none",
    "-gravity",
    "NorthWest",
    "-extent",
    "128x16",
    chevrons,
  ]);
  const data = Array.from(
    await run("magick", [
      letters,
      chevrons,
      "-append",
      "-depth",
      "8",
      "rgba:-",
    ]),
  );
  const mask = { width: 128, height: 80, data };
  const palette = await readFile(`${art}/decal-palette.json`, "utf8");
  recolorArrowMask(parseArrowMask(mask), JSON.parse(palette));
  await Promise.all([
    writeFile(`${assets}/inlays.json`, JSON.stringify(mask) + "\n"),
    writeFile(`${assets}/palette.json`, palette),
  ]);
} finally {
  await rm(work, { recursive: true, force: true });
}
