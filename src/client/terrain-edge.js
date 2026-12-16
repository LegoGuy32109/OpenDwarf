// @ts-check

import { elevationMask, shadowMaskToAtlasId } from "../shared/surface.js";
import { FLOOR_Z, PLAY_Z } from "../shared/single-plane.js";

const TILE = 64;
const HALF = TILE / 2;
const FRAME_V = 1 / 15;
/** @type {[number, number, number, number]} */
export const EDGE_COLOR = [0, 0, 0, 0.4];
/** @type {[number, number, number, number]} Smoked Paper's predominant color. */
export const FOG_EDGE_COLOR = [28 / 255, 25 / 255, 30 / 255, 0.9];

/** @typedef {(x: number, y: number, size: number, uv: [number, number, number, number]) => void} EmitShadow */

/**
 * A frame of the original shadow atlas straddles a four-tile junction.
 * In a playable world, wall corners select the frame and only known floor
 * corners receive its pixels.
 * @param {import('../shared/world.js').World} world @param {number} x @param {number} y
 * @param {number} viewZ @param {string} mode @param {import('../shared/visibility.js').Visibility} visibility
 * @param {import('../shared/surface.js').SurfaceLookup} surface @param {EmitShadow} emit
 * @param {EmitShadow} [emitFog] fog shading on known terrain beside unknown space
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
  emitFog,
) {
  const left = x * TILE + HALF;
  const top = y * TILE + HALF;
  const planar = world.planeZ !== undefined;
  if (!planar) {
    const mask = elevationMask(world, x, y, viewZ, mode, visibility, surface);
    if (mask) {
      emit(left, top, TILE, [
        0,
        (shadowMaskToAtlasId(mask) - 1) * FRAME_V,
        1,
        FRAME_V,
      ]);
    }
    if (!emitFog) return;
  }

  let walls = 0;
  let floors = 0;
  let known = 0;
  for (let corner = 0; corner < 4; corner++) {
    const tile = surface(x + (corner & 1), y + (corner >> 1));
    if (tile) known |= 1 << corner;
    if (tile?.z === PLAY_Z) walls |= 1 << corner;
    if (tile?.z === FLOOR_Z) floors |= 1 << corner;
  }
  if (planar) emitJunction(left, top, walls, floors, emit);
  if (emitFog) emitJunction(left, top, 15 ^ known, known, emitFog);
}

/** @param {number} left @param {number} top @param {number} sources @param {number} receivers @param {EmitShadow} emit */
function emitJunction(left, top, sources, receivers, emit) {
  if (!sources || !receivers) return;
  const v = (shadowMaskToAtlasId(sources) - 1) * FRAME_V;
  // Source quadrants have no alpha, so one quad can cover the junction
  // when every other quadrant receives the tint.
  if ((sources | receivers) === 15) {
    emit(left, top, TILE, [0, v, 1, FRAME_V]);
    return;
  }
  // Clip wall shadows to known floor quadrants along a sight boundary.
  for (let corner = 0; corner < 4; corner++) {
    if (!(receivers & (1 << corner))) continue;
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
