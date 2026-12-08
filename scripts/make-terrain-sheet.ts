// Assemble unchanged Excalibur block PNGs with Aseprite batch mode.
// bun scripts/make-terrain-sheet.ts
import { writeTerrainShades } from "./make-terrain-shades.ts";
import { runCommand } from "./run-command.ts";
import { TERRAIN_TEXTURES } from "../src/shared/surface.js";
const result = await runCommand("aseprite", [
  "-b",
  ...TERRAIN_TEXTURES.map((name) => `art/excalibur/block/${name}.png`),
  "--sheet-type",
  "vertical",
  "--sheet",
  "public/assets/terrain.png",
]);
if (!result.success) throw new Error(new TextDecoder().decode(result.stderr));
await writeTerrainShades();
