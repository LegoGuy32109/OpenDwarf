// @ts-check
import { NATURAL_TERRAIN_TEXTURES, TERRAIN_FRAMES } from "../shared/surface.js";

/** @typedef {[number,number,number]} Shade */
/** @typedef {{width:number,height:number,indices:number[],shades:Shade[]}} IndexedTerrain */

/** @param {HTMLImageElement} image @param {IndexedTerrain} data */
export function openTerrainAtlas(image, data) {
  const height = image.height * NATURAL_TERRAIN_TEXTURES.length /
    TERRAIN_FRAMES;
  if (
    data.width !== image.width || data.height !== height ||
    data.indices.length !== data.width * height || data.shades.length === 0 ||
    !data.indices.every((i) =>
      Number.isInteger(i) && i >= 0 && i < data.shades.length
    ) ||
    !data.shades.every((shade) =>
      shade.length === 3 &&
      shade.every((value) =>
        Number.isInteger(value) && value >= 0 && value <= 255
      )
    )
  ) throw new Error("Invalid terrain shade atlas");
  return {
    ...data,
    pixels: new ImageData(data.width, data.height),
  };
}

/** @param {ReturnType<typeof openTerrainAtlas>} atlas @param {Shade[]} palette */
export function recolorTerrainAtlas(atlas, palette) {
  paintTerrainShades(atlas.pixels, atlas.indices, palette);
  atlas.shades = palette.map(([r, g, b]) => [r, g, b]);
  return atlas.pixels;
}

/** @param {ReturnType<typeof openTerrainAtlas>} atlas @param {Shade[]} palette @param {number} frame */
export function previewStone(atlas, palette, frame) {
  const height = atlas.height / NATURAL_TERRAIN_TEXTURES.length;
  const pixels = new ImageData(atlas.width, height);
  paintTerrainShades(
    pixels,
    atlas.indices,
    palette,
    frame * atlas.width * height,
  );
  return pixels;
}

/** @param {ImageData} pixels @param {number[]} indices @param {Shade[]} palette @param {number} [offset] */
function paintTerrainShades(pixels, indices, palette, offset = 0) {
  for (let i = 0; i < pixels.width * pixels.height; i++) {
    const [r, g, b] = palette[indices[offset + i]];
    pixels.data.set([r, g, b, 255], i * 4);
  }
}
