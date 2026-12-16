// bun scripts/make-excalibur-masonry.ts <Excalibur block textures directory>
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runCommand } from "./run-command.ts";

type RGB = [number, number, number];

const size = 16;
const source = process.argv[2];
if (!source) throw new Error("Pass the Excalibur block textures directory.");
const output = resolve("art/excalibur/masonry");
const { shades: stone } = await Bun.file("public/assets/terrain-shades.json")
  .json() as { shades: RGB[] };
if (stone.length !== 6) throw new Error("Expected the six stone shades.");
const names = (await readdir(source)).filter((name) =>
  name !== "button_blackstone.png" &&
  /^[a-z0-9_]*(?:sandstone|nether_brick|blackstone)[a-z0-9_]*\.png$/.test(name)
).sort();
if (names.length === 0) throw new Error("No Excalibur masonry tiles found.");

function gpl(name: string, colors: RGB[]) {
  return [
    "GIMP Palette",
    `Name: ${name}`,
    "Columns: 6",
    "#",
    ...colors.map((rgb) => {
      const hex = rgb.map((value) => value.toString(16).padStart(2, "0")).join(
        "",
      );
      return `${rgb.join(" ")}\t#${hex}`;
    }),
    "",
  ].join("\n");
}

function luminance([r, g, b]: RGB) {
  return r * 2126 + g * 7152 + b * 722;
}

async function readTile(file: string) {
  const path = join(source, file);
  const info = await runCommand("magick", [
    "identify",
    "-format",
    "%wx%h",
    path,
  ]);
  const result = await runCommand("magick", [
    path,
    "-alpha",
    "on",
    "-depth",
    "8",
    "rgba:-",
  ]);
  if (
    !info.success ||
    new TextDecoder().decode(info.stdout) !== `${size}x${size}` ||
    !result.success || result.stdout.length !== size * size * 4
  ) throw new Error(`Expected a ${size}×${size} tile in ${path}`);
  const colors = new Map<number, RGB>();
  const pixels = [];
  for (let i = 0; i < result.stdout.length; i += 4) {
    const [r, g, b, alpha] = result.stdout.subarray(i, i + 4);
    if (alpha !== 0 && alpha !== 255) {
      throw new Error(`Partial alpha in ${path}`);
    }
    const key = alpha === 0 ? -1 : r * 65536 + g * 256 + b;
    pixels.push(key);
    if (key >= 0) colors.set(key, [r, g, b]);
  }
  const sorted = [...colors].sort(([a, rgbA], [b, rgbB]) =>
    luminance(rgbA) - luminance(rgbB) || a - b
  );
  if (sorted.length === 0) throw new Error(`Empty texture in ${path}`);
  const original = sorted.map(([, rgb]) => rgb);
  const last = sorted.length - 1;
  const ranks = new Map(sorted.map(([key], i) => [
    key,
    1 +
    Math.round(
      last === 0 ? (stone.length - 1) / 2 : i * (stone.length - 1) / last,
    ),
  ]));
  const shades = stone.map((_, i) =>
    original[Math.round(i * last / (stone.length - 1))]
  );
  return {
    name: file.slice(0, -4),
    original,
    shades,
    indices: Uint8Array.from(pixels, (key) => ranks.get(key) ?? 0),
  };
}

// Write native cels from the exact index values to preserve transparent pixels
// and keep all six palette slots, even when a tile uses fewer colors.
const writeSprites = `
local names = assert(io.open(app.params.names, "r"))
local pixels = assert(io.open(app.params.pixels, "rb"))
local palette = Palette(tonumber(app.params.count) + 1)
palette:setColor(0, Color{r=0, g=0, b=0, a=0})
for i=1,#palette-1 do
  local r, g, b = string.byte(assert(pixels:read(3)), 1, 3)
  palette:setColor(i, Color{r=r, g=g, b=b, a=255})
end
for name in names:lines() do
  local sprite = Sprite(16, 16, ColorMode.INDEXED)
  sprite.transparentColor = 0
  sprite:setPalette(palette)
  sprite.layers[1].name = "Stone shades"
  sprite.cels[1].image.bytes = assert(pixels:read(256))
  assert(sprite:saveAs(app.params.output .. "/" .. name .. ".ase"))
  sprite:close()
end
pixels:close()
names:close()
`;

const tiles = [];
for (const name of names) tiles.push(await readTile(name));
const work = await mkdtemp(join(tmpdir(), "opendwarf-masonry-"));
const tileDir = join(output, "tiles");
const paletteDir = join(output, "palettes");
try {
  await mkdir(tileDir, { recursive: true });
  await mkdir(paletteDir, { recursive: true });
  const namesPath = join(work, "names.txt");
  const pixelsPath = join(work, "pixels.bin");
  const scriptPath = join(work, "write.lua");
  await Bun.write(namesPath, tiles.map(({ name }) => name).join("\n"));
  await Bun.write(
    pixelsPath,
    Buffer.concat([
      Buffer.from(stone.flat()),
      ...tiles.map(({ indices }) => indices),
    ]),
  );
  await Bun.write(scriptPath, writeSprites);
  const result = await runCommand("aseprite", [
    "-b",
    "--script-param",
    `names=${namesPath}`,
    "--script-param",
    `pixels=${pixelsPath}`,
    "--script-param",
    `count=${stone.length}`,
    "--script-param",
    `output=${tileDir}`,
    "--script",
    scriptPath,
  ]);
  if (
    !result.success ||
    (await Promise.all(
      tiles.map(({ name }) => Bun.file(join(tileDir, `${name}.ase`)).exists()),
    )).some((exists) => !exists)
  ) {
    throw new Error(
      new TextDecoder().decode(result.stderr) ||
        "Aseprite did not export the masonry tiles.",
    );
  }
  for (const { name, original } of tiles) {
    await Bun.write(join(paletteDir, `${name}.gpl`), gpl(name, original));
  }
  await Bun.write(
    "public/assets/masonry-shades.json",
    JSON.stringify(tiles.map(({ name, shades, indices }) => ({
      name,
      shades,
      indices: Array.from(indices).join(""),
    }))) + "\n",
  );
  console.log(
    `Exported ${tiles.length} indexed masonry tiles and their original palettes.`,
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
