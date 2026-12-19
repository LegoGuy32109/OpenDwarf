// @ts-check
// Reach for mining and placing: the 3x3x3 around an entity, open path and
// sight (ADR 0009). The world host checks it for its own player and every guest.

import { centerTile } from "./locomotion.js";
import { OPEN, readTile } from "./terrain.js";
import { tileKey } from "./visibility.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {{x:number,y:number,z:number}} Tile */

/** The cursor outline color and opacity, and the dimmed icon's opacity. */
export const CURSOR_ICON_DIM = 0.35;

/**
 * The path rule alone: `tile` lies in the 3x3x3 around the entity's center
 * tile and an open path leads to it (ADR 0009). No sight check.
 * @param {World} world @param {Player} player @param {Tile} tile
 * @returns {boolean}
 */
export function pathReach(world, player, tile) {
  if (
    world.planeZ !== undefined &&
    (player.z !== world.planeZ || tile.z !== world.planeZ)
  ) return false;
  if (world.floorStyle === "tutorial-world" && tile.z !== player.z) {
    return false;
  }
  const bounds = world.limits;
  if (
    bounds && !world.generateChunk &&
    (tile.x < bounds.minX || tile.x > bounds.maxX || tile.y < bounds.minY ||
      tile.y > bounds.maxY || tile.z < bounds.minZ || tile.z > bounds.maxZ)
  ) return false;
  const cx = centerTile(player.x);
  const cy = centerTile(player.y);
  const dx = tile.x - cx;
  const dy = tile.y - cy;
  const dz = tile.z - player.z;
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(dz) > 1) return false;
  /** @param {number} x @param {number} y @param {number} z */
  const open = (x, y, z) => readTile(world, x, y, z) === OPEN;
  /** On one level: an orthogonal neighbor, or a diagonal with an open side. @param {number} z */
  const sameLevel = (z) =>
    dx === 0 || dy === 0 || open(cx + dx, cy, z) || open(cx, cy + dy, z);
  const above = dx === 0 && dy === 0;
  if (dz === 0) return sameLevel(player.z);
  if (dz > 0) {
    return above || (open(cx, cy, tile.z) && sameLevel(tile.z));
  }
  return !above && open(tile.x, tile.y, player.z);
}

/**
 * The full rule: in the path rule and seen now. `sees` answers for the
 * entity's current sight (the host's per-peer visible set, or the host's own
 * `scene.visibility`).
 * @param {World} world @param {Player} player @param {Tile} tile
 * @param {(tile:Tile) => boolean} sees
 * @returns {boolean}
 */
export function inReach(world, player, tile, sees) {
  return pathReach(world, player, tile) && sees(tile);
}

/**
 * An entity's sight as the `sees` function the checks take: a tile is seen when
 * it is in the visible set, or always when `all` is set (a master view).
 * @param {Set<string>} visible @param {boolean} [all]
 * @returns {(tile:Tile) => boolean}
 */
export function seesFrom(visible, all = false) {
  return (tile) => all || visible.has(tileKey(tile.x, tile.y, tile.z));
}

/**
 * Whether a peer sees a dropped item: the item's tile or the floor under it is
 * in its visible set, so mining around a corner shows the floor first.
 * @param {Set<string>} visible @param {Tile} tile
 */
export function itemSeen(visible, tile) {
  return visible.has(tileKey(tile.x, tile.y, tile.z)) ||
    visible.has(tileKey(tile.x, tile.y, tile.z - 1));
}
