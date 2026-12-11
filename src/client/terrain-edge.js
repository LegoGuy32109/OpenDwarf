// @ts-check

import { elevationMask, shadowMaskToAtlasId } from "../shared/surface.js";
import { FLOOR_Z, PLAY_Z } from "../shared/single-plane.js";

const TILE = 64;
const HALF = TILE / 2;
const FRAME_V = 1 / 15;
/** @type {[number, number, number, number]} */
export const EDGE_COLOR = [1, 1, 1, 0.4];

/** @typedef {(x: number, y: number, size: number, uv: [number, number, number, number]) => void} EmitShadow */

/**
 * A frame of the original shadow atlas straddles a four-tile junction.
 * In a playable world, wall corners select the frame and only known floor
 * corners receive its pixels.
 * @param {import('../shared/world.js').World} world @param {number} x @param {number} y
 * @param {number} viewZ @param {string} mode @param {import('../shared/visibility.js').Visibility} visibility
 * @param {import('../shared/surface.js').SurfaceLookup} surface @param {EmitShadow} emit
 */
export function emitEdgeShadow(
  world,
  x,
  y,
  viewZ,
  mode,
  visibility,
  surface,
  emit,
) {
  const left = x * TILE + HALF;
  const top = y * TILE + HALF;
  if (world.planeZ === undefined) {
    const mask = elevationMask(world, x, y, viewZ, mode, visibility, surface);
    if (mask) {
      emit(left, top, TILE, [
        0,
        (shadowMaskToAtlasId(mask) - 1) * FRAME_V,
        1,
        FRAME_V,
      ]);
    }
    return;
  }

  let walls = 0;
  let floors = 0;
  for (let corner = 0; corner < 4; corner++) {
    const tile = surface(x + (corner & 1), y + (corner >> 1));
    if (tile?.z === PLAY_Z) walls |= 1 << corner;
    if (tile?.z === FLOOR_Z) floors |= 1 << corner;
  }
  if (!walls || !floors) return;

  const v = (shadowMaskToAtlasId(walls) - 1) * FRAME_V;
  if ((walls | floors) === 15) {
    emit(left, top, TILE, [0, v, 1, FRAME_V]);
    return;
  }
  // At a sight boundary some quadrants have no surface. Keep the same atlas
  // frame, but draw only the quadrants that land on a known floor.
  for (let corner = 0; corner < 4; corner++) {
    if (!(floors & (1 << corner))) continue;
    const dx = corner & 1;
    const dy = corner >> 1;
    emit(left + dx * HALF, top + dy * HALF, HALF, [
      dx / 2,
      v + dy * FRAME_V / 2,
      0.5,
      FRAME_V / 2,
    ]);
  }
}
