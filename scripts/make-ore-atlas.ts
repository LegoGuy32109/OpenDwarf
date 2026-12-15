// bun scripts/make-ore-atlas.ts
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { MATERIALS, ORE_FRAMES } from "../src/shared/materials.js";
import {
  INDEXED_TERRAIN_FRAMES,
  NATURAL_TERRAIN_TEXTURES,
  TERRAIN_FRAMES,
} from "../src/shared/surface.js";
import { runCommand } from "./run-command.ts";

type RGB = [number, number, number];
type TerrainShades = {
  width: number;
  height: number;
  shades: RGB[];
  indices: number[];
};
type Ore = {
  name: string;
  frame: number;
  playable: boolean;
  shades: RGB[];
  indices: number[];
  verticalIndices: number[];
};
type LightMask = { top: number; rows: string[] };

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
const copperRamp: RGB[] = [
  [91, 49, 45],
  [127, 65, 56],
  [181, 102, 68],
  [219, 127, 88],
  [255, 170, 127],
];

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

function luminance([r, g, b]: RGB) {
  return 2126 * r + 7152 * g + 722 * b;
}

function depositColor(name: string, rgb: RGB): RGB {
  if (name === "redstone" && rgb.join(",") === "66,57,47") {
    return [102, 20, 35];
  }
  if (name === "copper") {
    const brightness = luminance(rgb);
    return copperRamp.reduce((closest, shade) =>
      Math.abs(luminance(shade) - brightness) <
          Math.abs(luminance(closest) - brightness)
        ? shade
        : closest
    );
  }
  return rgb;
}

function readShadeMask(
  label: string,
  mask: LightMask | undefined,
  shadeCount: number,
) {
  if (
    !mask || !Number.isInteger(mask.top) || mask.top < 0 ||
    mask.top + mask.rows.length > tile ||
    mask.rows.some((row) => row.length !== tile || !/^[.1-9]+$/.test(row))
  ) throw new Error(`Invalid shade mask for ${label}`);

  return Array.from({ length: tilePixels }, (_, index) => {
    const x = index % tile, y = Math.floor(index / tile);
    const pixel = mask.rows[y - mask.top]?.[x] ?? ".";
    const rank = pixel === "." ? 0 : Number(pixel);
    if (rank > shadeCount) {
      throw new Error(`Invalid shade rank for ${label} at ${x},${y}`);
    }
    return rank;
  });
}

function readOres(
  source: Uint8Array,
  stoneShades: RGB[],
  lighting: Record<string, LightMask>,
  redstoneMask: LightMask,
  redstoneV: Uint8Array,
): Ore[] {
  // The ore backgrounds use several stone patterns with the same RGB swatches.
  const stone = new Set(stoneShades.map((rgb) => rgb.join(",")));
  return Array.from({ length: ORE_FRAMES }, (_, frame) => {
    const material = MATERIALS.find((entry) => entry.oreFrame === frame);
    if (!material && frame !== 5) throw new Error(`Unknown ore frame ${frame}`);
    const name = material?.name.replace(/ ore$/, "") ?? "copper";
    const pixels = Array.from({ length: tilePixels }, (_, index): RGB => {
      const at = (frame * tilePixels + index) * 4;
      if (source[at + 3] !== 255) {
        throw new Error(`Source ore ${frame} is not opaque`);
      }
      return [source[at], source[at + 1], source[at + 2]];
    });
    const deposits = pixels.map((rgb) =>
      stone.has(rgb.join(",")) ? null : depositColor(name, rgb)
    );
    const byColor = new Map(
      deposits.flatMap((rgb) => rgb ? [[rgb.join(","), rgb] as const] : []),
    );
    const shades = [...byColor.values()].sort((a, b) =>
      luminance(a) - luminance(b)
    );
    const byShade = new Map(
      shades.map((rgb, index) => [rgb.join(","), index + 1]),
    );
    const indices = name === "redstone"
      ? readShadeMask(name, redstoneMask, shades.length)
      : deposits.map((rgb) => rgb ? byShade.get(rgb.join(","))! : 0);
    if (!indices.includes(0) || !indices.some(Boolean)) {
      throw new Error(`Could not separate deposit and background for ${name}`);
    }
    const verticalIndices = name === "redstone"
      ? indicesFromPixels(redstoneV, byShade)
      : readShadeMask(`${name} V`, lighting[name], shades.length);
    // Redstone's two silhouettes are authored independently.
    if (name !== "redstone") {
      for (const [index, rank] of verticalIndices.entries()) {
        const x = index % tile, y = Math.floor(index / tile);
        if ((rank === 0) !== (indices[(tile - 1 - y) * tile + x] === 0)) {
          throw new Error(`Invalid vertical geometry for ${name} at ${x},${y}`);
        }
      }
    }
    return {
      name,
      frame,
      playable: material !== undefined,
      shades,
      indices,
      verticalIndices,
    };
  });
}

function indicesFromPixels(pixels: Uint8Array, byShade: Map<string, number>) {
  return Array.from({ length: tilePixels }, (_, index) => {
    const offset = index * 4;
    const alpha = pixels[offset + 3];
    if (alpha === 0) return 0;
    const shade = byShade.get(pixels.subarray(offset, offset + 3).join(","));
    if (alpha !== 255 || shade === undefined) {
      throw new Error(
        `Invalid redstone V color at ${index % tile},${
          Math.floor(index / tile)
        }`,
      );
    }
    return shade;
  });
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

function orientedIndices(shape: Ore, { h, v } = orientations[0]) {
  const indices = v ? shape.verticalIndices : shape.indices;
  return indices.map((_, index) => {
    const x = index % tile, y = Math.floor(index / tile);
    return indices[y * tile + (h ? tile - 1 - x : x)];
  });
}

function paintDeposit(shape: Ore, shades: RGB[], flip = orientations[0]) {
  const pixels = new Uint8Array(tilePixels * 4);
  for (const [index, rank] of orientedIndices(shape, flip).entries()) {
    if (rank === 0) continue;
    // Preserve darkest and lightest roles when two ramps differ in length.
    const fraction = shape.shades.length === 1
      ? 0.5
      : (rank - 1) / (shape.shades.length - 1);
    const rgb = shades[Math.round(fraction * (shades.length - 1))];
    pixels.set([...rgb, 255], index * 4);
  }
  return pixels;
}

function makeCombinations(
  terrain: TerrainShades,
  ores: Ore[],
  font: Uint8Array,
) {
  const sheet = new Sheet(
    (firstOreColumn + ores.length * orientations.length) * tile,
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
    for (const [shapeIndex, shape] of ores.entries()) {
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
    for (const [paletteIndex, palette] of ores.entries()) {
      const y = panelY + (headerRows + paletteIndex) * tile;
      sheet.text(labels, font, palette.name, 0, y);
      for (let col = baseColumn; col < sheet.width / tile; col++) {
        sheet.blit(base, stone, tile, col * tile, y);
      }
      for (const [shapeIndex, shape] of ores.entries()) {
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

function makeSources(source: Uint8Array, ores: Ore[], font: Uint8Array) {
  const firstIndexX = 112;
  const swatchesX = 184;
  const sheet = new Sheet(256, (1 + ores.length) * tile);
  const originals = sheet.addLayer("Original ore tiles");
  const deposits = sheet.addLayer("Ore deposits");
  const ranks = sheet.addLayer("Shade index preview");
  const swatches = sheet.addLayer("Palette swatches");
  const labels = sheet.addLayer("Labels");
  sheet.guide(labels, 0, 0, sheet.width, tile);
  for (
    const [name, x] of [["SOURCE", 0], ["MASK", 76], [
      "SWATCHES",
      swatchesX,
    ]] as const
  ) {
    sheet.text(labels, font, name, x, 0);
  }
  for (const [column, flip] of orientations.entries()) {
    sheet.text(
      labels,
      font,
      flip.name === "none" ? "0" : flip.name,
      firstIndexX + column * tile,
      0,
    );
  }
  for (const ore of ores) {
    const y = (ore.frame + 1) * tile;
    const start = ore.frame * tilePixels * 4;
    const muted = ore.shades.map((_, i): RGB => {
      const gray = 32 +
        Math.round(208 * i / Math.max(1, ore.shades.length - 1));
      return [gray, gray, gray];
    });
    sheet.blit(
      originals,
      source.subarray(start, start + tilePixels * 4),
      tile,
      0,
      y,
    );
    sheet.guide(labels, 16, y, 66, tile);
    sheet.text(labels, font, ore.name, 18, y);
    sheet.blit(deposits, paintDeposit(ore, ore.shades), tile, 84, y);
    for (const [column, flip] of orientations.entries()) {
      sheet.blit(
        ranks,
        paintDeposit(ore, muted, flip),
        tile,
        firstIndexX + column * tile,
        y,
      );
    }
    for (const [index, rgb] of ore.shades.entries()) {
      const x = swatchesX + index * 4;
      sheet.blit(
        swatches,
        Uint8Array.from(Array.from({ length: 32 }, () => [...rgb, 255]).flat()),
        4,
        x,
        y + 4,
      );
    }
  }
  return sheet;
}

async function writeIndexTexture(work: string, ores: Ore[]) {
  const sheet = new Sheet(orientations.length * tile, ores.length * tile);
  const layer = sheet.addLayer("Index");
  for (const ore of ores) {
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

async function writeDepositTexture(work: string, ores: Ore[]) {
  const sheet = new Sheet(
    ores.length * orientations.length * tile,
    ores.length * tile,
  );
  const layer = sheet.addLayer("Ore deposits");
  for (const palette of ores) {
    for (const shape of ores) {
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

async function readRedstoneV(work: string) {
  const png = join(work, "redstone-v.png");
  await command("aseprite", [
    "-b",
    "--layer",
    "Ore deposits",
    join(output, "redstone-v.ase"),
    "--save-as",
    png,
  ], work);
  return readRgba(png, tile, tile);
}

const work = await mkdtemp(join(tmpdir(), "od-ores-"));
try {
  const [
    terrain,
    source,
    originalRock,
    font,
    lighting,
    redstoneMask,
    redstoneV,
  ] = await Promise.all([
    Bun.file("public/assets/terrain-shades.json").json() as Promise<
      TerrainShades
    >,
    readRgba("public/assets/ores.png", tile, ORE_FRAMES * tile),
    readRgba("public/assets/terrain.png", tile, TERRAIN_FRAMES * tile),
    readRgba("public/assets/font.png", 256, 48),
    Bun.file(join(output, "vertical-lighting.json")).json() as Promise<
      Record<string, LightMask>
    >,
    Bun.file(join(output, "redstone-mask.json")).json() as Promise<LightMask>,
    readRedstoneV(work),
  ]);
  if (
    terrain.width !== tile ||
    terrain.height !== INDEXED_TERRAIN_FRAMES * tile ||
    terrain.indices.length !== terrain.width * terrain.height ||
    terrain.indices.some((index) => !terrain.shades[index])
  ) {
    throw new Error("Unexpected natural rock shade atlas");
  }
  // Source ore tiles use the original stone RGB values.
  const originalStoneShades = Array.from(
    { length: tilePixels },
    (_, i): RGB => {
      const offset = i * 4;
      return [
        originalRock[offset],
        originalRock[offset + 1],
        originalRock[offset + 2],
      ];
    },
  );
  const ores = readOres(
    source,
    originalStoneShades,
    lighting,
    redstoneMask,
    redstoneV,
  );
  await mkdir(output, { recursive: true });
  await writeSheets(work, {
    "ore-combinations": makeCombinations(terrain, ores, font),
    "ore-overlays": makeSources(source, ores, font),
  });
  await writeIndexTexture(work, ores);
  await writeDepositTexture(work, ores);
  await Bun.write(
    join(output, "ore-palettes.json"),
    JSON.stringify(
      {
        version: 1,
        tileSize: tile,
        terrainShades: "public/assets/terrain-shades.json",
        rocks: NATURAL_TERRAIN_TEXTURES,
        orientations,
        indexTexture: "ore-indices.png",
        combinations: { baseColumn, firstOreColumn, panelRows, headerRows },
        ores,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
