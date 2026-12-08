// Build the shared stone ramp and one shade index per natural terrain pixel.
import {
  NATURAL_TERRAIN_TEXTURES,
  TERRAIN_FRAMES,
} from "../src/shared/surface.js";
import { runCommand } from "./run-command.ts";

export async function writeTerrainShades(path = "public/assets/terrain.png") {
  const size = await runCommand("magick", [
    "identify",
    "-format",
    "%w %h",
    path,
  ]);
  const pixels = await runCommand("magick", [path, "-depth", "8", "rgba:-"]);
  if (!size.success || !pixels.success) {
    throw new Error("ImageMagick could not read the terrain atlas");
  }
  const [width, sourceHeight] = new TextDecoder().decode(size.stdout)
    .trim().split(" ").map(Number);
  const frameSize = width * sourceHeight / TERRAIN_FRAMES;
  const height = sourceHeight * NATURAL_TERRAIN_TEXTURES.length /
    TERRAIN_FRAMES;
  if (
    !Number.isInteger(height) ||
    pixels.stdout.length !== width * sourceHeight * 4
  ) {
    throw new Error("Unexpected terrain atlas size");
  }
  const indices: number[] = [];
  const shades: number[][] = [];
  const andesiteFrame = NATURAL_TERRAIN_TEXTURES.indexOf("andesite");
  /** Cumulative pixel counts for the distinct brightness levels in plain stone. */
  const ends: number[] = [];
  for (let frame = 0; frame < NATURAL_TERRAIN_TEXTURES.length; frame++) {
    const brightness = Array.from({ length: frameSize }, (_, index) => {
      const p = (frame * frameSize + index) * 4;
      return Math.round(
        pixels.stdout[p] * 0.2126 + pixels.stdout[p + 1] * 0.7152 +
          pixels.stdout[p + 2] * 0.0722,
      );
    });
    const sorted = brightness.toSorted((a, b) => a - b);
    const roles = new Map<number, number>();
    for (let first = 0; first < frameSize;) {
      let end = first + 1;
      while (end < frameSize && sorted[end] === sorted[first]) end++;
      if (frame === 0) {
        // Plain stone already uses the warm stone colors behind the ore.
        const pixel = brightness.indexOf(sorted[first]) * 4;
        shades.push(Array.from(pixels.stdout.subarray(pixel, pixel + 3)));
        ends.push(end);
      }
      const rank = (first + end) / 2;
      const shade = ends.findIndex((limit) => rank < limit);
      // Separate andesite's dominant midtone from its lighter flecks.
      roles.set(
        sorted[first],
        frame === andesiteFrame && sorted[first] === 94 ? shade - 1 : shade,
      );
      first = end;
    }
    indices.push(...brightness.map((value) => roles.get(value)!));
  }
  await Bun.write(
    "public/assets/terrain-shades.json",
    JSON.stringify({ width, height, shades, indices }) + "\n",
  );
}

if (import.meta.main) await writeTerrainShades();
