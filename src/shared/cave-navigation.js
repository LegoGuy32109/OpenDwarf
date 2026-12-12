// @ts-check
import { centerTile, PLAYER_SIZE } from "./locomotion.js";
import { isSolid } from "./world.js";
import {
  FOV_RADIUS,
  hasLineOfSight,
  tileKey,
  visibilityPosition,
} from "./visibility.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Tile} Tile */
/** @typedef {Tile & {steps:number, first:Tile|null}} Route */
const NEIGHBORS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

/** @param {number} x @param {number} y */
export function beyondSafeApproach(x, y) {
  return (x - 16) ** 2 + (y - 15) ** 2 >= 16 ** 2;
}

/**
 * Search cardinal steps in loaded, supported cave floor. Collision with
 * moving bodies is handled by locomotion.
 * @param {World} world @param {Tile} from @param {number} maxSteps
 * @param {number} budget @param {(node:Route)=>boolean} [done]
 * @param {boolean} [throughApproach] Sound can travel through the safe approach.
 */
export function caveRoutes(
  world,
  from,
  maxSteps,
  budget,
  done,
  throughApproach = false,
) {
  /** @type {Route[]} */
  const queue = [{ ...from, steps: 0, first: null }];
  const visited = new Set([tileKey(from.x, from.y, from.z)]);
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index];
    if (done?.(node)) break;
    if (node.steps >= maxSteps) continue;
    for (const [dx, dy] of NEIGHBORS) {
      if (queue.length >= budget) break;
      const x = node.x + dx, y = node.y + dy, z = node.z;
      const key = tileKey(x, y, z);
      if (visited.has(key)) continue;
      visited.add(key);
      const at = { x, y, z };
      if (
        (!throughApproach && !beyondSafeApproach(x, y)) ||
        isSolid(world, x, y, z) || !isSolid(world, x, y, z - 1)
      ) continue;
      queue.push({ ...at, steps: node.steps + 1, first: node.first ?? at });
    }
  }
  return queue;
}

/** @param {World} world @param {Tile} at @param {import('./world.js').Player[]} players */
export function hiddenCaveSpawn(world, at, players) {
  return !players.some((player) => {
    if (player.z !== at.z) return false;
    const distance = Math.hypot(player.x - at.x, player.y - at.y);
    return distance < 8 || (distance <= FOV_RADIUS &&
      hasLineOfSight(world, visibilityPosition(player, world.tick), at));
  }) && !Object.values(world.players).some((entity) =>
    entity.health !== 0 && entity.z === at.z &&
    Math.hypot(entity.x - at.x, entity.y - at.y) < 0.8
  );
}

/** @param {World} world @param {Tile} from @param {Tile} to */
function straightPath(world, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const parts = Math.ceil(Math.hypot(dx, dy) / 0.1);
  const half = PLAYER_SIZE / 2 - 0.001;
  for (let i = 1; i <= parts; i++) {
    const x = from.x + dx * i / parts, y = from.y + dy * i / parts;
    if (!beyondSafeApproach(x, y)) return false;
    const left = centerTile(x - half), right = centerTile(x + half);
    const top = centerTile(y - half), bottom = centerTile(y + half);
    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = left; tx <= right; tx++) {
        if (isSolid(world, tx, ty, from.z)) return false;
      }
    }
    if (!isSolid(world, centerTile(x), centerTile(y), from.z - 1)) return false;
  }
  return true;
}

/** @param {World} world @param {Tile} mover */
export function caveSteering(world, mover) {
  /** @type {Tile|null} */
  let waypoint = null;
  let goalKey = "";
  let retryAt = 0;
  /** @param {Tile} goal */
  return (goal) => {
    if (straightPath(world, mover, goal)) {
      waypoint = null;
      goalKey = "";
      return goal;
    }
    const x = centerTile(goal.x), y = centerTile(goal.y), z = goal.z;
    const key = tileKey(x, y, z);
    if (
      key !== goalKey || world.tick >= retryAt ||
      (waypoint &&
        Math.hypot(waypoint.x - mover.x, waypoint.y - mover.y) <= 0.1)
    ) {
      goalKey = key;
      retryAt = world.tick + 12;
      const from = { x: centerTile(mover.x), y: centerTile(mover.y), z };
      /** @type {Tile|null} */
      let next = null;
      caveRoutes(world, from, 24, 480, (node) => {
        if (node.x !== x || node.y !== y) return false;
        next = node.first;
        return true;
      });
      waypoint = next;
    }
    if (!waypoint) return null;
    if (straightPath(world, mover, waypoint)) return waypoint;
    // Align to the current tile before taking a tight corner.
    const center = { x: centerTile(mover.x), y: centerTile(mover.y), z };
    return straightPath(world, mover, center) ? center : null;
  };
}
