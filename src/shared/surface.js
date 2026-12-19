// @ts-check

import { isSolid, WORLD_EDGE, Z_LEVELS_BELOW } from "./world.js";
import { tileVisibility } from "./visibility.js";
import { centerTile } from "./locomotion.js";
import {
  FLOOR_Z,
  PLAY_Z,
  SPAWN_FLOOR,
  UPPER_ROOM_FLOOR,
  UPPER_ROOM_Z,
} from "./single-plane.js";
import {
  chunkCoord,
  hasChunk,
  OPEN,
  readOreStyle,
  readTile,
  UNKNOWN,
} from "./terrain.js";
import {
  COBBLESTONE,
  materialInfo,
  ORE_DEFAULT_PATTERNS,
  ORE_FLIPS,
  ORE_FRAMES,
  ORE_STYLES,
  STAIR_BACKING,
  STAIR_LANDING,
} from "./materials.js";

/** @typedef {import('./visibility.js').Visibility} Visibility */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {import('./world.js').World} World */

export const DEPTH_TINTS = [
  [1, 1, 1],
  [0.75, 0.75, 0.75],
  [0.65, 0.65, 0.8],
  [0.43, 0.45, 0.61],
  [0.32, 0.34, 0.61],
  [0.2, 0.2, 0.4],
];

/** @param {number} mask */
export function shadowMaskToAtlasId(mask) {
  return ((mask & 1) << 2) | (mask & 2 ? 8 : 0) |
    ((mask & 4) >> 2) | (mask & 8 ? 2 : 0);
}

/** @typedef {{z:number,depth:number,seen:string,material:number,authoredFloor?:boolean}} Surface The top solid tile at a column: its level, its depth below `viewZ`, how it is seen, and its material. */
/** @typedef {(x:number,y:number)=>(Surface|null)} SurfaceLookup */

/** @param {World} world @param {number} x @param {number} y @param {number} viewZ @param {string} mode @param {Visibility} visibility @returns {Surface|null} */
export function surfaceAt(world, x, y, viewZ, mode, visibility) {
  if (world.planeZ !== undefined) {
    // Sight belongs to the playable cell, including its permanent support.
    const seen = mode === "master"
      ? "visible"
      : tileVisibility(visibility, x, y, PLAY_Z, world);
    if (seen === "unseen") return null;
    const memory = mode === "entity" ? visibility.rememberedTerrain : undefined;
    const cx = chunkCoord(x), cy = chunkCoord(y);
    const useMemory = memory &&
      (seen === "remembered" || !hasChunk(world, cx, cy));
    const terrain = useMemory ? memory : world;
    if (useMemory && !hasChunk(terrain, cx, cy)) return null;
    const cell = readTile(terrain, x, y, PLAY_Z);
    const z = cell === OPEN ? FLOOR_Z : PLAY_Z;
    const material = z === PLAY_Z ? cell : readTile(terrain, x, y, z);
    if (material === OPEN || (useMemory && material === UNKNOWN)) return null;
    return {
      z,
      depth: 0,
      seen: useMemory ? "remembered" : seen,
      material,
      authoredFloor: world.floorStyle === "spawn-room" && z === FLOOR_Z &&
        x >= SPAWN_FLOOR.minX && x <= SPAWN_FLOOR.maxX &&
        y >= SPAWN_FLOOR.minY && y <= SPAWN_FLOOR.maxY,
    };
  }
  const tutorial = world.floorStyle === "tutorial-world";
  for (let depth = 0; depth <= Z_LEVELS_BELOW; depth++) {
    const z = viewZ - depth;
    if (z < 0 && tutorial) break;
    if (!tutorial && !isSolid(world, x, y, z)) continue;
    const seen = mode === "master"
      ? "visible"
      : tileVisibility(visibility, x, y, z, world);
    const memory = tutorial && seen === "remembered"
      ? visibility.rememberedTerrain
      : undefined;
    const terrain = memory ?? world;
    const material = readTile(terrain, x, y, z);
    if (tutorial && material === OPEN) continue;
    if (
      tutorial &&
      (seen === "unseen" || material === UNKNOWN || material === STAIR_BACKING)
    ) return null;
    if (seen !== "unseen") {
      return {
        z,
        depth,
        seen,
        material,
        authoredFloor: tutorial && z === UPPER_ROOM_Z - 1 &&
          (material === STAIR_LANDING ||
            x >= UPPER_ROOM_FLOOR.minX && x <= UPPER_ROOM_FLOOR.maxX &&
              y >= UPPER_ROOM_FLOOR.minY && y <= UPPER_ROOM_FLOOR.maxY),
      };
    }
  }
  return null;
}

/**
 * Compute `surfaceAt` once for every tile of a rectangle, into a flat array.
 * The returned lookup reads the grid inside the rectangle and falls back to
 * `surfaceAt` outside it.
 * @param {World} world @param {number} left @param {number} top @param {number} width @param {number} height @param {number} viewZ @param {string} mode @param {Visibility} visibility
 * @returns {SurfaceLookup}
 */
export function surfaceGrid(
  world,
  left,
  top,
  width,
  height,
  viewZ,
  mode,
  visibility,
) {
  /** @type {(Surface|null)[]} */
  const cells = new Array(width * height);
  for (let gy = 0, at = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++, at++) {
      cells[at] = surfaceAt(
        world,
        left + gx,
        top + gy,
        viewZ,
        mode,
        visibility,
      );
    }
  }
  return (x, y) => {
    const gx = x - left;
    const gy = y - top;
    if (gx < 0 || gy < 0 || gx >= width || gy >= height) {
      return surfaceAt(world, x, y, viewZ, mode, visibility);
    }
    return cells[gy * width + gx];
  };
}

/**
 * Which corners of the tile at (x, y) have a solid tile one level above their
 * surface. Pass `lookup` to read surfaces from a `surfaceGrid`.
 * @param {World} world @param {number} x @param {number} y @param {number} viewZ @param {string} mode @param {Visibility} visibility @param {SurfaceLookup} [lookup]
 */
export function ceilingMask(world, x, y, viewZ, mode, visibility, lookup) {
  if (world.planeZ !== undefined) return 0;
  let mask = 0;
  for (let corner = 0; corner < 4; corner++) {
    const tx = x + (corner & 1), ty = y + (corner >> 1);
    const surface = cornerSurface(
      world,
      x,
      y,
      viewZ,
      mode,
      visibility,
      lookup,
      corner,
    );
    if (!surface || (mode === "entity" && surface.depth !== 0)) continue;
    const upper = mode === "master"
      ? "visible"
      : tileVisibility(visibility, tx, ty, viewZ + 1, world);
    if (upper !== "unseen" && isSolid(world, tx, ty, viewZ + 1)) {
      mask |= 1 << corner;
    }
  }
  return mask;
}

/**
 * Which corners of the tile at (x, y) sit at the highest surface of the four,
 * or 0 when all do. Pass `lookup` to read surfaces from a `surfaceGrid`.
 * @param {World} world @param {number} x @param {number} y @param {number} viewZ @param {string} mode @param {Visibility} visibility @param {SurfaceLookup} [lookup]
 */
export function elevationMask(world, x, y, viewZ, mode, visibility, lookup) {
  let highest = 127;
  let mask = 0;
  for (let corner = 0; corner < 4; corner++) {
    const surface = cornerSurface(
      world,
      x,
      y,
      viewZ,
      mode,
      visibility,
      lookup,
      corner,
    );
    const depth = surface ? surface.depth : 127;
    if (depth < highest) {
      highest = depth;
      mask = 1 << corner;
    } else if (depth === highest) mask |= 1 << corner;
  }
  if (highest === 127) return 0;
  return mask === 15 ? 0 : mask;
}

/** @param {World} world @param {Player} player @param {number} viewZ */
export function playerOccluded(world, player, viewZ) {
  if (player.z === viewZ) return false;
  const low = player.z < viewZ ? player.z + 1 : viewZ + 1;
  const high = player.z < viewZ ? viewZ : player.z;
  for (let z = low; z <= high; z++) {
    if (isSolid(world, centerTile(player.x), centerTile(player.y), z)) {
      return true;
    }
  }
  return false;
}

/**
 * Keep one full column and row of the loaded chunks (tiles `min` up to `max`)
 * visible. The camera may pass the loaded extent by up to half a viewport, so a
 * view wider than the terrain still pans; unknown terrain draws as stone.
 */
/** @param {number} desired @param {number} viewportPx @param {number} zoom @param {number} [max] @param {number} [min] */
export function clampCameraAxis(
  desired,
  viewportPx,
  zoom,
  max = WORLD_EDGE,
  min = 0,
) {
  const half = viewportPx / zoom / 2;
  return Math.max(
    min * 64 + 64 - half,
    Math.min(max * 64 - 64 + half, desired),
  );
}

/** Master view pan speed in world pixels per millisecond at zoom 1. */
export const MASTER_PAN_SPEED = 0.48;

/**
 * How far the master camera moves in one frame, in world pixels. Dividing by
 * the zoom keeps the screen speed the same at every zoom.
 * @param {number} direction -1 to 1 @param {number} dtMs @param {number} zoom
 */
export function masterPanStep(direction, dtMs, zoom) {
  return direction * dtMs * MASTER_PAN_SPEED / zoom;
}

/**
 * The tiles the master camera looks at, as a rectangle (`max` values exclusive).
 * @param {{x:number,y:number}} camera world pixels @param {number} widthPx @param {number} heightPx @param {number} zoom
 */
export function masterViewTiles(camera, widthPx, heightPx, zoom) {
  const halfX = widthPx / zoom / 2 / 64;
  const halfY = heightPx / zoom / 2 / 64;
  const x = camera.x / 64;
  const y = camera.y / 64;
  return { minX: x - halfX, minY: y - halfY, maxX: x + halfX, maxY: y + halfY };
}

/** Read a corner without allocating iterator or coordinate objects.
 * @param {World} world @param {number} x @param {number} y @param {number} viewZ @param {string} mode @param {Visibility} visibility @param {SurfaceLookup|undefined} lookup @param {number} corner */
function cornerSurface(world, x, y, viewZ, mode, visibility, lookup, corner) {
  const tx = x + (corner & 1), ty = y + (corner >> 1);
  return lookup
    ? lookup(tx, ty)
    : surfaceAt(world, tx, ty, viewZ, mode, visibility);
}

/** Exact remembered multiplier, shared by both terrain paths. @type {[number,number,number,number]} */
export const REMEMBERED_TINT = [1, 0.95, 0.78, 1];
/** Atlas order shared with scripts/make-terrain-sheet.ts. */
export const NATURAL_TERRAIN_TEXTURES = [
  "stone",
  "andesite",
  "diorite",
  "granite",
];
/** Authored paving and placed blocks follow the natural textures. */
export const TERRAIN_TEXTURES = [
  ...NATURAL_TERRAIN_TEXTURES,
  "smooth_stone",
  "cobblestone",
  "polished_andesite",
  "polished_diorite",
  "polished_granite",
];
export const TERRAIN_FRAMES = TERRAIN_TEXTURES.length;
/** Fixed dark square paving throughout the authored spawn-room floor. */
const SPAWN_FLOOR_FRAME = TERRAIN_TEXTURES.indexOf("smooth_stone");
const COBBLESTONE_FRAME = TERRAIN_TEXTURES.indexOf("cobblestone");
/** Natural rock, smooth stone, and cobblestone share one palette upload. */
export const INDEXED_TERRAIN_FRAMES = COBBLESTONE_FRAME + 1;

/** Smooth coordinate noise makes coherent patches independent of chunks and load order. @param {number} x @param {number} y */
export function terrainPatch(x, y) {
  const scale = 7;
  const gx = Math.floor(x / scale), gy = Math.floor(y / scale);
  const fx = smooth(x / scale - gx), fy = smooth(y / scale - gy);
  const a = hash(gx, gy) * (1 - fx) + hash(gx + 1, gy) * fx;
  const b = hash(gx, gy + 1) * (1 - fx) + hash(gx + 1, gy + 1) * fx;
  return a * (1 - fy) + b * fy;
}
/** Render variants never change terrain material, mining time, or drops. @param {number} x @param {number} y @param {number} _z */
export function terrainFrame(x, y, _z) {
  // Smooth noise is concentrated around its middle. This measured upper
  // quartile, rather than 0.75, leaves approximately 75% plain stone.
  if (terrainPatch(x, y) < 0.663) return 0;
  // An independently offset field gives each accent coherent patches rather
  // than nested rings around the rarest noise peaks. Both levels share them.
  const accent = terrainPatch(x + 18713, y - 31777);
  return accent < 0.395 ? 1 : accent < 0.606 ? 2 : 3;
}
/** @param {Surface} tile @param {number} x @param {number} y @returns {[number,number,number,number]} */
export function terrainUv(tile, x, y) {
  const frame = tile.material === COBBLESTONE
    ? COBBLESTONE_FRAME
    : tile.authoredFloor
    ? SPAWN_FLOOR_FRAME
    : terrainFrame(x, y, tile.z);
  return [
    0,
    frame / TERRAIN_FRAMES,
    1,
    1 / TERRAIN_FRAMES,
  ];
}

/** @param {World} world @param {Surface} tile @param {number} x @param {number} y @param {Visibility} [visibility] @returns {[number,number,number,number]|null} */
export function oreUv(world, tile, x, y, visibility) {
  const palette = materialInfo(tile.material)?.oreFrame;
  if (palette === null || palette === undefined) return null;
  const memory = tile.seen === "remembered"
    ? visibility?.rememberedTerrain
    : undefined;
  const style = readOreStyle(memory ?? world, x, y, tile.z);
  // Authored ores use their own pattern with coordinate-stable flips.
  const column = style ? style - 1 : ORE_DEFAULT_PATTERNS[palette] * ORE_FLIPS +
    Math.floor(hash(x, y) * ORE_FLIPS);
  return [
    column / ORE_STYLES,
    palette / ORE_FRAMES,
    1 / ORE_STYLES,
    1 / ORE_FRAMES,
  ];
}
/** Floors use a neutral dark multiplier; walls retain the texture's full value. @param {Surface} tile @param {boolean} planar @param {number} [_x] world x reserved for terrain tint @param {number} [_y] world y reserved for terrain tint @returns {[number,number,number,number]} */
export function surfaceColor(tile, planar, _x = 0, _y = 0) {
  const remembered = tile.seen === "remembered";
  if (planar) {
    if (tile.z === FLOOR_Z) {
      return remembered ? REMEMBERED_FLOOR_COLOR : FLOOR_COLOR;
    }
    return remembered ? REMEMBERED_TINT : WHITE_COLOR;
  }
  if (remembered) return REMEMBERED_DEPTH_COLORS[tile.depth];
  return DEPTH_COLORS[tile.depth];
}

/** @param {number} t */
function smooth(t) {
  return t * t * (3 - 2 * t);
}
/** @param {number} a @param {number} b */
function hash(a, b) {
  let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** @type {[number,number,number,number]} */
const FLOOR_COLOR = [0.62, 0.62, 0.62, 1];
/** @type {[number,number,number,number]} */
const WHITE_COLOR = [1, 1, 1, 1];
/** @type {[number,number,number,number][]} */
const DEPTH_COLORS = DEPTH_TINTS.map(([r, g, b]) => [r, g, b, 1]);

/** Apply a subtle memory tint after the surface's own shading.
 * @param {[number,number,number,number]} color @returns {[number,number,number,number]}
 */
function rememberedColor(color) {
  return [
    color[0] * REMEMBERED_TINT[0],
    color[1] * REMEMBERED_TINT[1],
    color[2] * REMEMBERED_TINT[2],
    color[3] * REMEMBERED_TINT[3],
  ];
}
const REMEMBERED_FLOOR_COLOR = rememberedColor(FLOOR_COLOR);
const REMEMBERED_DEPTH_COLORS = DEPTH_COLORS.map(rememberedColor);
