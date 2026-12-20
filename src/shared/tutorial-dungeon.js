// @ts-check
import {
  PROTECTED_BRICK,
  STAIR_BACKING,
  STAIR_LANDING,
  STAIR_NORTH,
  TUTORIAL_FLOOR,
  TUTORIAL_WALL,
} from "./materials.js";
import { PLAY_Z, UPPER_ROOM_FLOOR, UPPER_ROOM_Z } from "./single-plane.js";
import { recordSound } from "./sound.js";
import { OPEN, readTile, writeTile } from "./terrain.js";
import { roomRecipe } from "./world-recipes.js";
import { worldBuilder } from "./world-builder.js";

export const TUTORIAL_X = 4;
export const TUTORIAL_DUMMY_ID = "tutorial-dummy";
const stairX = (UPPER_ROOM_FLOOR.minX + UPPER_ROOM_FLOOR.maxX) / 2;
const landingY = UPPER_ROOM_FLOOR.maxY + 1;
const gateY = landingY + UPPER_ROOM_Z - PLAY_Z + 1;
const left = stairX - 1;
const right = stairX + 1;

export const TUTORIAL_DUMMY = { x: stairX, y: gateY + 2, z: PLAY_Z };
export const UPPER_CHECKPOINT = { x: stairX, y: 16, z: UPPER_ROOM_Z };

export const TUTORIAL_GATE = [left, stairX, right].map((x) => ({
  x,
  y: gateY,
  z: PLAY_Z,
}));

/** @param {import("./world.js").Tile} player */
export function enteredUpperRoom(player) {
  return player.z === UPPER_ROOM_Z && player.y >= UPPER_ROOM_FLOOR.minY - 0.5 &&
    player.y < landingY - 0.5 && player.x >= left - 0.5 &&
    player.x < right + 0.5;
}

/** @param {import("./world.js").World} world @param {string} source */
export function openTutorialGate(world, source) {
  let opened = false;
  for (const tile of TUTORIAL_GATE) {
    if (readTile(world, tile.x, tile.y, tile.z) !== PROTECTED_BRICK) continue;
    writeTile(world, tile.x, tile.y, tile.z, OPEN);
    recordSound(world, { tags: ["mine", "break", "stone"], ...tile, source });
    opened = true;
  }
  return opened;
}

/** @param {number} [seed] @param {{encounters?:boolean}} [options] */
export function tutorialDungeon(seed, options) {
  const upper = roomRecipe(seed, { ...options, tutorial: true, trader: true });
  const builder = worldBuilder().bounds({
    ...upper.bounds,
    maxX: Math.max(34, upper.bounds.maxX),
  })
    .seed(upper.seed).generator("caves", { zOffset: UPPER_ROOM_Z - PLAY_Z });
  for (const { cx, cy } of upper.pinned) builder.pin(cx, cy);
  builder.pin(2, 0).pin(2, 1);
  builder.place(upper, { x: 0, y: 0, z: UPPER_ROOM_Z - PLAY_Z }, {
    spawns: false,
  });

  const rooms = [
    [2, 7, 10, 15],
    [11, 10, 13, 10],
    [14, 5, 15, 10],
    [14, 5, 21, 6],
    [20, 5, 21, 11],
    [17, 11, 25, 16],
    [20, 16, 21, 21],
    [17, 21, 28, 28],
    [14, 24, 17, 24],
    [2, 24, 13, 28],
  ];
  /** @param {number} x @param {number} y */
  const inside = (x, y) =>
    rooms.some(([left, top, right, bottom]) =>
      x >= left && x <= right && y >= top && y <= bottom
    );
  for (let y = 4; y <= 29; y++) {
    for (let x = 1; x <= 29; x++) {
      const wx = x + TUTORIAL_X;
      if (inside(x, y)) {
        builder.tile({ x: wx, y, z: PLAY_Z }, OPEN);
        builder.tile({ x: wx, y, z: PLAY_Z - 1 }, TUTORIAL_FLOOR);
      } else if (
        rooms.some(([left, top, right, bottom]) =>
          x >= left - 1 && x <= right + 1 && y >= top - 1 && y <= bottom + 1
        )
      ) {
        builder.tile({ x: wx, y, z: PLAY_Z }, TUTORIAL_WALL);
      }
    }
  }

  // Enclose the flight on every level and cut an open shaft above its treads.
  builder.fill({
    minX: left - 1,
    maxX: right + 1,
    minY: landingY,
    maxY: gateY - 1,
    minZ: 0,
    maxZ: UPPER_ROOM_Z,
  }, PROTECTED_BRICK);
  builder.fill({
    minX: left,
    maxX: right,
    minY: landingY,
    maxY: gateY - 1,
    minZ: 0,
    maxZ: UPPER_ROOM_Z - 1,
  }, STAIR_BACKING);
  for (let y = landingY + 1; y < gateY; y++) {
    const z = PLAY_Z + gateY - 1 - y;
    builder.fill({
      minX: left,
      maxX: right,
      minY: y,
      maxY: y,
      minZ: z + 1,
      maxZ: UPPER_ROOM_Z,
    }, OPEN);
    builder.fill({
      minX: left,
      maxX: right,
      minY: y,
      maxY: y,
      minZ: z,
      maxZ: z,
    }, STAIR_NORTH);
  }
  builder.fill({
    minX: left,
    maxX: right,
    minY: landingY,
    maxY: landingY,
    minZ: UPPER_ROOM_Z,
    maxZ: UPPER_ROOM_Z,
  }, OPEN);
  builder.fill({
    minX: left,
    maxX: right,
    minY: landingY - 1,
    maxY: landingY,
    minZ: UPPER_ROOM_Z - 1,
    maxZ: UPPER_ROOM_Z - 1,
  }, STAIR_LANDING);
  // Close the rear of the opening at the upper level. The gate below
  // still opens onto the first tread.
  builder.fill({
    minX: left - 1,
    maxX: right + 1,
    minY: gateY,
    maxY: gateY,
    minZ: UPPER_ROOM_Z,
    maxZ: UPPER_ROOM_Z,
  }, PROTECTED_BRICK);
  for (const gate of TUTORIAL_GATE) {
    builder.tile(gate, PROTECTED_BRICK);
    builder.tile({ ...gate, z: PLAY_Z - 1 }, STAIR_LANDING);
  }
  // Leave headroom for entering the first tread underneath the upper cap.
  builder.fill({
    minX: left,
    maxX: right,
    minY: gateY,
    maxY: gateY,
    minZ: PLAY_Z + 1,
    maxZ: UPPER_ROOM_Z - 1,
  }, OPEN);
  builder.spawn({ x: 6 + TUTORIAL_X, y: 12, z: PLAY_Z });
  for (const [x, y] of [[5, 12], [7, 12], [6, 13], [5, 13], [7, 13]]) {
    builder.spawn({ x: x + TUTORIAL_X, y, z: PLAY_Z });
  }
  builder.entity({
    id: TUTORIAL_DUMMY_ID,
    role: "training-dummy",
    at: TUTORIAL_DUMMY,
  });
  return {
    ...builder.definition(),
    floorStyle: /** @type {const} */ ("tutorial-world"),
  };
}
