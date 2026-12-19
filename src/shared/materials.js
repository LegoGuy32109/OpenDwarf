// @ts-check

import { OPEN, STONE, UNKNOWN } from "./terrain.js";

/**
 * Terrain tile materials. The ids are stored in chunk data and sent on the
 * wire, so they never change. Add new materials at the end. Every material
 * above `OPEN` is solid and blocks movement like stone.
 */
export const COAL = 3;
export const IRON_ORE = 4;
export const GOLD_ORE = 5;
export const LAPIS = 6;
export const REDSTONE = 7;
export const DIAMOND = 8;
export const EMERALD = 9;
export const COBBLESTONE = 10;
export const TUTORIAL_WALL = 11;
export const TUTORIAL_FLOOR = 12;
export const PROTECTED_BRICK = 13;
export const STAIR_NORTH = 14;
export const STAIR_EAST = 15;
export const STAIR_SOUTH = 16;
export const STAIR_WEST = 17;
export const STAIR_LANDING = 18;
export const STAIR_BACKING = 19;
/** The largest material id the wire accepts. */
export const MAX_MATERIAL = STAIR_BACKING;

/** @param {number} material */
export function stairDirection(material) {
  return STAIR_DIRECTIONS[material - STAIR_NORTH];
}

const STAIR_DIRECTIONS = /** @type {readonly (readonly [number,number])[]} */ (
  [[0, -1], [1, 0], [0, 1], [-1, 0]]
);

/**
 * @typedef {{id:number,name:string,itemKind:string|null,oreFrame:number|null,miningSeconds:number|null}} MaterialInfo
 * `itemKind` is the item kind (`items.js`) that mining the tile drops. `oreFrame` is the ore palette row, or null
 * when the material is drawn from the floor atlas. `miningSeconds` is how long
 * a pickaxe takes to mine the tile, or null when the tile cannot be mined.
 */

/** @type {readonly MaterialInfo[]} */
export const MATERIALS = Object.freeze([
  {
    id: UNKNOWN,
    name: "unknown",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: OPEN,
    name: "air",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STONE,
    name: "stone",
    itemKind: "stone",
    oreFrame: null,
    miningSeconds: 1,
  },
  { id: COAL, name: "coal", itemKind: "coal", oreFrame: 0, miningSeconds: 1.5 },
  {
    id: IRON_ORE,
    name: "iron ore",
    itemKind: "iron ore",
    oreFrame: 3,
    miningSeconds: 2,
  },
  {
    id: GOLD_ORE,
    name: "gold ore",
    itemKind: "gold ore",
    oreFrame: 2,
    miningSeconds: 3,
  },
  {
    id: LAPIS,
    name: "lapis",
    itemKind: "lapis",
    oreFrame: 6,
    miningSeconds: 3,
  },
  {
    id: REDSTONE,
    name: "redstone",
    itemKind: "redstone",
    oreFrame: 7,
    miningSeconds: 3,
  },
  {
    id: DIAMOND,
    name: "diamond",
    itemKind: "diamond",
    oreFrame: 1,
    miningSeconds: 4.5,
  },
  {
    id: EMERALD,
    name: "emerald",
    itemKind: "emerald",
    oreFrame: 4,
    miningSeconds: 4.5,
  },
  {
    id: COBBLESTONE,
    name: "cobblestone",
    itemKind: "stone",
    oreFrame: null,
    miningSeconds: 1,
  },
  {
    id: TUTORIAL_WALL,
    name: "stone brick",
    itemKind: "stone",
    oreFrame: null,
    miningSeconds: 1,
  },
  {
    id: TUTORIAL_FLOOR,
    name: "stone paving",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: PROTECTED_BRICK,
    name: "protected brick",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_NORTH,
    name: "north stair",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_EAST,
    name: "east stair",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_SOUTH,
    name: "south stair",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_WEST,
    name: "west stair",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_LANDING,
    name: "stair landing",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
  {
    id: STAIR_BACKING,
    name: "stair backing",
    itemKind: null,
    oreFrame: null,
    miningSeconds: null,
  },
]);

/** Stable atlas column groups and palette rows. Append new entries. */
export const ORE_PATTERNS = Object.freeze([
  "nugget1",
  "nugget2",
  "vien",
  "nugget3",
  "gem",
  "nugget4",
  "nugget5",
  "crystal",
]);
export const ORE_PALETTES = Object.freeze([
  "coal",
  "diamond",
  "gold",
  "iron",
  "emerald",
  "copper",
  "lapis",
  "redstone",
]);
/** Default pattern per palette for hand-placed ore. */
export const ORE_DEFAULT_PATTERNS = Object.freeze(
  [
    "nugget1",
    "nugget2",
    "vien",
    "nugget3",
    "gem",
    "nugget4",
    "nugget5",
    "crystal",
  ].map((name) => ORE_PATTERNS.indexOf(name)),
);
export const ORE_FRAMES = ORE_PALETTES.length;
export const ORE_FLIPS = 4;
export const ORE_STYLES = ORE_PATTERNS.length * ORE_FLIPS;

/** The seven ore materials, in id order. */
export const ORE_MATERIALS = Object.freeze(
  MATERIALS.filter((info) => info.oreFrame !== null).map((info) => info.id),
);

/** @param {number} material @returns {MaterialInfo|null} */
export function materialInfo(material) {
  return MATERIALS[material] ?? null;
}

/** @param {number} material */
export function materialSound(material) {
  return materialInfo(material === COBBLESTONE ? STONE : material)?.name;
}

/** True for an id a chunk may hold. */
/** @param {number} material */
export function isMaterial(material) {
  return Number.isInteger(material) && material >= 0 &&
    material <= MAX_MATERIAL;
}
