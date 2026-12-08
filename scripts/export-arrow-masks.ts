// Export lossless role masks from the approved Aseprite shading source.
// bun scripts/export-arrow-masks.ts
import { runCommand } from "./run-command.ts";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  ARROW_ROLES,
  encodeArrowMask,
  parseArrowPalette,
} from "../src/shared/arrow-palette.js";

async function run(command: string, args: string[], input?: Uint8Array) {
  const result = await runCommand(command, args, { input: input });
  if (!result.success) throw new Error(new TextDecoder().decode(result.stderr));
  return result.stdout;
}

await run("aseprite", [
  "-b",
  "art/ui/target-corners.aseprite",
  "--save-as",
  "public/assets/ui/target-corners.png",
]);

const palette: unknown = JSON.parse(
  await readFile("public/assets/ui/palettes/gold.json", "utf8"),
);
const temp = await mkdtemp(join(tmpdir(), "opendwarf-arrow-masks-"));
try {
  const sheet = `${temp}/source.png`;
  await run("aseprite", [
    "-b",
    "art/ui/direction-arrows.aseprite",
    "--sheet-type",
    "horizontal",
    "--sheet",
    sheet,
  ]);
  const size = new TextDecoder().decode(
    await run("magick", ["identify", "-format", "%wx%h", sheet]),
  );
  if (size !== "32x16") {
    throw new Error("Arrow source must contain two 16x16 master frames");
  }
  const raw = await run("magick", [sheet, "-depth", "8", "rgba:-"]);
  await mkdir("public/assets/ui", { recursive: true });
  for (const [frame, name] of ["cardinal", "diagonal"].entries()) {
    const data = new Uint8ClampedArray(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
      data.set(
        raw.slice((y * 32 + frame * 16) * 4, (y * 32 + frame * 16 + 16) * 4),
        y * 16 * 4,
      );
    }
    const mask = encodeArrowMask({ width: 16, height: 16, data }, palette);
    await writeFile(
      `public/assets/ui/arrow-${name}-mask.json`,
      JSON.stringify({ ...mask, data: Array.from(mask.data) }) + "\n",
    );
    await run("magick", [
      "-size",
      "16x16",
      "-depth",
      "8",
      "rgba:-",
      `public/assets/ui/arrow-${name}-mask.png`,
    ], new Uint8Array(mask.data));
  }
  const colors = parseArrowPalette(palette);
  const swatches = colors.map((color, i) =>
    `${color.slice(0, 3).join(" ")} ${ARROW_ROLES[i]}`
  );
  await writeFile(
    "art/ui/arrow-gold.gpl",
    [
      "GIMP Palette",
      "Name: OpenDwarf Arrow Gold",
      "Columns: 4",
      "#",
      ...swatches,
      "",
    ].join("\n"),
  );
  console.log("Exported two 16x16 role masks and the four-color gold palette.");
} finally {
  await rm(temp, { recursive: true });
}
