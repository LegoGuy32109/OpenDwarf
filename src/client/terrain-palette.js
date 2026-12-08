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
  for (let i = 0; i < atlas.indices.length; i++) {
    const [r, g, b] = palette[atlas.indices[i]];
    atlas.pixels.data.set([r, g, b, 255], i * 4);
  }
  atlas.shades = palette.map(([r, g, b]) => [r, g, b]);
  return atlas.pixels;
}
