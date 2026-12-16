// bun scripts/make-ore-atlas.ts
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  ORE_FRAMES,
  ORE_PALETTES,
  ORE_PATTERNS,
} from "../src/shared/materials.js";
import {
  INDEXED_TERRAIN_FRAMES,
  NATURAL_TERRAIN_TEXTURES,
} from "../src/shared/surface.js";
import { runCommand } from "./run-command.ts";

type RGB = [number, number, number];
type TerrainShades = {
  width: number;
  height: number;
  shades: RGB[];
  indices: number[];
};
type Palette = { name: string; frame: number; shades: RGB[] };
type Pattern = {
  name: string;
  frame: number;
  steps: number;
  indices: number[];
  verticalIndices: number[];
};

const tile = 16;
const tilePixels = tile * tile;
const orientations = [
  { name: "none", h: false, v: false },
  { name: "H", h: true, v: false },
  { name: "V", h: false, v: true },
  { name: "HV", h: true, v: true },
];
const baseColumn = 4;
const firstOreColumn = baseColumn + 1;
const headerRows = 2;
const panelRows = headerRows + ORE_FRAMES;
const output = resolve("art/ores");
async function command(name: string, args: string[], cwd?: string) {
  const result = await runCommand(name, args, { cwd });
  if (!result.success) {
    throw new Error(
      `${name} exited ${result.code}: ${
        new TextDecoder().decode(result.stderr)
      }`,
    );
  }
  return result.stdout;
}

async function readRgba(path: string, width: number, height: number) {
  const size = await command("magick", ["identify", "-format", "%w %h", path]);
  if (new TextDecoder().decode(size) !== `${width} ${height}`) {
    throw new Error(`Unexpected image dimensions in ${path}`);
  }
  return command("magick", [path, "-alpha", "on", "-depth", "8", "rgba:-"]);
}

async function readPalette(name: string, frame: number): Promise<Palette> {
  const shades = await Bun.file(join(output, "palettes", name + ".json"))
    .json();
  if (
    !Array.isArray(shades) || !shades.length ||
    shades.some((rgb) =>
      !Array.isArray(rgb) || rgb.length !== 3 ||
      rgb.some((v) => !Number.isInteger(v) || v < 0 || v > 255)
    )
  ) throw new Error("Invalid RGB palette: " + name);
  return { name, frame, shades };
}

// Read palette indices directly so changing preview colors cannot alter the mask.
const extractPattern = `
local s = app.open(app.params.source)
assert(s and s.width == 16 and s.height == 32 and s.colorMode == ColorMode.INDEXED)
assert(s.transparentColor == 0 and #s.frames == 1 and #s.layers == 1)
local image = Image(s.spec)
image:drawSprite(s, 1)
local f = assert(io.open(app.params.target, "wb"))
f:write(string.char(#s.palettes[1]-1), image.bytes)
f:close()
`;

async function readPatterns(work: string): Promise<Pattern[]> {
  const script = join(work, "extract.lua");
  await Bun.write(script, extractPattern);
  const patterns: Pattern[] = [];
  for (const [frame, name] of ORE_PATTERNS.entries()) {
    const source = join(output, "patterns", name + ".ase");
    const target = join(work, name + ".bin");
    await command("aseprite", [
      "-b",
      "--script-param",
      "source=" + source,
      "--script-param",
      "target=" + target,
      "--script",
      script,
    ]);
    const [steps, ...pixels] = await Bun.file(target).bytes();
    const indices = pixels.slice(0, tilePixels);
    const verticalIndices = pixels.slice(tilePixels);
    if (
      !steps || pixels.length !== 2 * tilePixels || pixels.some((rank) =>
        rank > steps
      ) || [indices, verticalIndices].some((mask) =>
        !mask.includes(0) || !mask.some(Boolean)
      )
    ) throw new Error("Invalid pattern: " + name);
    patterns.push({ name, frame, steps, indices, verticalIndices });
  }
  return patterns;
}

class Sheet {
  readonly layers: Record<string, Uint8Array> = {};

  constructor(readonly width: number, readonly height: number) {}

  addLayer(name: string) {
    const pixels = new Uint8Array(this.width * this.height * 4);
    this.layers[name] = pixels;
    return pixels;
  }

  blit(
    layer: Uint8Array,
    pixels: Uint8Array,
    width: number,
    x: number,
    y: number,
  ) {
    const stride = width * 4;
    for (let row = 0; row < pixels.length / stride; row++) {
      layer.set(
        pixels.subarray(row * stride, (row + 1) * stride),
        ((y + row) * this.width + x) * 4,
      );
    }
  }

  guide(
    layer: Uint8Array,
    x: number,
    y: number,
    width: number,
    height: number,
  ) {
    const pixels = new Uint8Array(width * height * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set([36, 33, 41, 255], i);
    this.blit(layer, pixels, width, x, y);
  }

  text(
    layer: Uint8Array,
    font: Uint8Array,
    value: string,
    x: number,
    y: number,
  ) {
    for (const char of value) {
      const glyph = char.charCodeAt(0) - 33;
      if (glyph >= 0) {
        // Use the game's 8×16 VGA font atlas.
        const gx = (glyph % 32) * 8;
        const gy = Math.floor(glyph / 32) * 16;
        for (let py = 0; py < 16; py++) {
          for (let px = 0; px < 8; px++) {
            if (font[((gy + py) * 256 + gx + px) * 4 + 3]) {
              layer.set(
                [232, 221, 200, 255],
                ((y + py) * this.width + x + px) * 4,
              );
            }
          }
        }
      }
      x += 8;
    }
  }
}

function orientedIndices(shape: Pattern, { h, v } = orientations[0]) {
  const indices = v ? shape.verticalIndices : shape.indices;
  return indices.map((_, index) => {
    const x = index % tile, y = Math.floor(index / tile);
    return indices[y * tile + (h ? tile - 1 - x : x)];
  });
}

function paintDeposit(shape: Pattern, shades: RGB[], flip = orientations[0]) {
  const pixels = new Uint8Array(tilePixels * 4);
  for (const [index, rank] of orientedIndices(shape, flip).entries()) {
    if (rank === 0) continue;
    // Preserve darkest and lightest roles when two ramps differ in length.
    const fraction = shape.steps === 1 ? 0.5 : (rank - 1) / (shape.steps - 1);
    const rgb = shades[Math.round(fraction * (shades.length - 1))];
    pixels.set([...rgb, 255], index * 4);
  }
  return pixels;
}

function makeCombinations(
  terrain: TerrainShades,
  patterns: Pattern[],
  palettes: Palette[],
  font: Uint8Array,
) {
  const sheet = new Sheet(
    (firstOreColumn + patterns.length * orientations.length) * tile,
    NATURAL_TERRAIN_TEXTURES.length * panelRows * tile,
  );
  const base = sheet.addLayer("Base rock");
  const deposits = sheet.addLayer("Ore deposits");
  const labels = sheet.addLayer("Labels");
  sheet.guide(labels, 0, 0, baseColumn * tile, sheet.height);
  for (const [rockIndex, rock] of NATURAL_TERRAIN_TEXTURES.entries()) {
    const panelY = rockIndex * panelRows * tile;
    const start = rockIndex * tilePixels;
    const stone = Uint8Array.from(
      terrain.indices.slice(start, start + tilePixels).flatMap((
        index,
      ) => [...terrain.shades[index], 255]),
    );
    sheet.guide(labels, 0, panelY, sheet.width, headerRows * tile);
    sheet.text(labels, font, rock.toUpperCase(), 0, panelY);
    sheet.text(labels, font, "COLOR", 0, panelY + tile);
    sheet.text(labels, font, "BASE", baseColumn * tile - 18, panelY + tile);
    for (const [shapeIndex, shape] of patterns.entries()) {
      const groupX = (firstOreColumn + shapeIndex * orientations.length) * tile;
      sheet.text(labels, font, shape.name.toUpperCase(), groupX, panelY);
      for (const [flipIndex, flip] of orientations.entries()) {
        sheet.text(
          labels,
          font,
          flip.name === "none" ? "0" : flip.name,
          groupX + flipIndex * tile + (flip.name === "HV" ? 0 : 4),
          panelY + tile,
        );
      }
    }
    for (const [paletteIndex, palette] of palettes.entries()) {
      const y = panelY + (headerRows + paletteIndex) * tile;
      sheet.text(labels, font, palette.name, 0, y);
      for (let col = baseColumn; col < sheet.width / tile; col++) {
        sheet.blit(base, stone, tile, col * tile, y);
      }
      for (const [shapeIndex, shape] of patterns.entries()) {
        for (const [flipIndex, flip] of orientations.entries()) {
          const x =
            (firstOreColumn + shapeIndex * orientations.length + flipIndex) *
            tile;
          sheet.blit(
            deposits,
            paintDeposit(shape, palette.shades, flip),
            tile,
            x,
            y,
          );
        }
      }
    }
  }
  return sheet;
}

function makeSources(
  patterns: Pattern[],
  palettes: Palette[],
  font: Uint8Array,
) {
  const sheet = new Sheet(
    288,
    (1 + Math.max(patterns.length, palettes.length)) * tile,
  );
  const ranks = sheet.addLayer("Shade index preview");
  const swatches = sheet.addLayer("Palette swatches");
  const labels = sheet.addLayer("Labels");
  sheet.guide(labels, 0, 0, sheet.width, tile);
  sheet.text(labels, font, "PATTERN", 0, 0);
  sheet.text(labels, font, "PALETTE", 160, 0);
  for (const [column, flip] of orientations.entries()) {
    sheet.text(
      labels,
      font,
      flip.name === "none" ? "0" : flip.name,
      80 + column * tile,
      0,
    );
  }
  for (const shape of patterns) {
    const y = (shape.frame + 1) * tile;
    sheet.text(labels, font, shape.name, 0, y);
    const muted = Array.from({ length: shape.steps }, (_, i): RGB => {
      const value = 32 + Math.round(208 * i / Math.max(1, shape.steps - 1));
      return [value, value, value];
    });
    for (const [column, flip] of orientations.entries()) {
      sheet.blit(
        ranks,
        paintDeposit(shape, muted, flip),
        tile,
        80 + column * tile,
        y,
      );
    }
  }
  for (const palette of palettes) {
    const y = (palette.frame + 1) * tile;
    sheet.text(labels, font, palette.name, 160, y);
    for (const [index, rgb] of palette.shades.entries()) {
      sheet.blit(
        swatches,
        Uint8Array.from(Array.from({ length: 32 }, () => [...rgb, 255]).flat()),
        4,
        232 + index * 4,
        y + 4,
      );
    }
  }
  return sheet;
}

async function writeIndexTexture(work: string, patterns: Pattern[]) {
  const sheet = new Sheet(orientations.length * tile, patterns.length * tile);
  const layer = sheet.addLayer("Index");
  for (const ore of patterns) {
    for (const [column, flip] of orientations.entries()) {
      const pixels = Uint8Array.from(
        orientedIndices(ore, flip).flatMap((
          index,
        ) => [index, index, index, index ? 255 : 0]),
      );
      sheet.blit(layer, pixels, tile, column * tile, ore.frame * tile);
    }
  }
  await writePng(work, sheet, layer, join(output, "ore-indices.png"));
}

async function writeDepositTexture(
  work: string,
  patterns: Pattern[],
  palettes: Palette[],
) {
  const sheet = new Sheet(
    patterns.length * orientations.length * tile,
    palettes.length * tile,
  );
  const layer = sheet.addLayer("Ore deposits");
  for (const palette of palettes) {
    for (const shape of patterns) {
      for (const [flipColumn, flip] of orientations.entries()) {
        const x = (shape.frame * orientations.length + flipColumn) * tile;
        sheet.blit(
          layer,
          paintDeposit(shape, palette.shades, flip),
          tile,
          x,
          palette.frame * tile,
        );
      }
    }
  }
  await writePng(work, sheet, layer, resolve("public/assets/ore-deposits.png"));
}

async function writePng(
  work: string,
  sheet: Sheet,
  pixels: Uint8Array,
  path: string,
) {
  await Bun.write(join(work, "sheet.rgba"), pixels);
  await command("magick", [
    "-size",
    `${sheet.width}x${sheet.height}`,
    "-depth",
    "8",
    "rgba:sheet.rgba",
    "-strip",
    "-define",
    "png:exclude-chunks=all",
    `PNG32:${path}`,
  ], work);
}

// The batch script writes editable RGBA layers in one native save per sheet.
const saveNative = `
local function save(name, width, height, layerNames)
  local sprite = Sprite(width, height, ColorMode.RGB)
  sprite.gridBounds = Rectangle(0, 0, 16, 16)
  for i, nameOfLayer in ipairs(layerNames) do
    local layer = i == 1 and sprite.layers[1] or sprite:newLayer()
    layer.name = nameOfLayer
    local image = Image(width, height, ColorMode.RGB)
    local file = assert(io.open(name .. "-" .. i .. ".rgba", "rb"))
    image.bytes = file:read("*a")
    file:close()
    if layer:cel(1) then layer:cel(1).image = image
    else sprite:newCel(layer, 1, image, Point(0, 0)) end
  end
  sprite:saveAs(name .. ".ase")
  sprite:close()
end
`;

async function writeSheets(work: string, sheets: Record<string, Sheet>) {
  const calls = [];
  for (const [name, sheet] of Object.entries(sheets)) {
    const layers = Object.entries(sheet.layers);
    await Promise.all(
      layers.map(([, pixels], i) =>
        Bun.write(join(work, `${name}-${i + 1}.rgba`), pixels)
      ),
    );
    calls.push(
      `save("${name}", ${sheet.width}, ${sheet.height}, {${
        layers.map(([name]) => JSON.stringify(name)).join(", ")
      }})`,
    );
  }
  await Bun.write(join(work, "save.lua"), saveNative + calls.join("\n"));
  await command("aseprite", ["-b", "--script", "save.lua"], work);
  for (const name of Object.keys(sheets)) {
    const contents = await Bun.file(join(work, `${name}.ase`)).arrayBuffer();
    await Bun.write(join(output, `${name}.ase`), contents);
  }
}

const work = await mkdtemp(join(tmpdir(), "od-ores-"));
try {
  const [terrain, font, patterns, palettes] = await Promise.all([
    Bun.file("public/assets/terrain-shades.json").json() as Promise<
      TerrainShades
    >,
    readRgba("public/assets/font.png", 256, 48),
    readPatterns(work),
    Promise.all(ORE_PALETTES.map(readPalette)),
  ]);
  if (
    terrain.width !== tile ||
    terrain.height !== INDEXED_TERRAIN_FRAMES * tile ||
    terrain.indices.length !== terrain.width * terrain.height ||
    terrain.indices.some((index) => !terrain.shades[index])
  ) {
    throw new Error("Unexpected natural rock shade atlas");
  }
  await writeSheets(work, {
    "ore-combinations": makeCombinations(terrain, patterns, palettes, font),
    "ore-overlays": makeSources(patterns, palettes, font),
  });
  await writeIndexTexture(work, patterns);
  await writeDepositTexture(work, patterns, palettes);
} finally {
  await rm(work, { recursive: true, force: true });
}
