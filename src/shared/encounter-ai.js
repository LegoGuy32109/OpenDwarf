// @ts-check
import { centerTile, moveEntity, speedTilesPerSecond } from "./locomotion.js";
import { meleeActionLocked, startEnemySwing, stepEnemySwing } from "./melee.js";
import { FOV_RADIUS, hasLineOfSight } from "./visibility.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {typeof import('./encounter-rooms.js').ENCOUNTER_ROOMS[keyof typeof import('./encounter-rooms.js').ENCOUNTER_ROOMS]} Room */

/** @param {Room} room @param {Player} player */
function inside(room, player) {
  const x = centerTile(player.x), y = centerTile(player.y);
  return x >= room.minX && x <= room.maxX && y >= room.minY && y <= room.maxY;
}

/** @param {World} world @param {Player} enemy @param {Room} room */
export function createEncounterAI(world, enemy, room) {
  const speed = speedTilesPerSecond() *
    (enemy.monster === "zombie" ? 2 / 3 : 1);
  /** @type {string|undefined} */
  let targetId;
  /** @param {Player} target */
  function sees(target) {
    return Boolean(
      target.health && !target.npc && target.z === enemy.z &&
        inside(room, target) &&
        Math.hypot(target.x - enemy.x, target.y - enemy.y) <= FOV_RADIUS &&
        hasLineOfSight(world, {
          x: centerTile(enemy.x),
          y: centerTile(enemy.y),
          z: enemy.z,
        }, { x: centerTile(target.x), y: centerTile(target.y), z: target.z }),
    );
  }
  return () => {
    if (!world.players[enemy.id]) return false;
    const target = targetId ? world.players[targetId] : undefined;
    const hit = stepEnemySwing(world, enemy, target);
    if (meleeActionLocked(world, enemy)) return hit;
    let seen = target && sees(target) ? target : undefined;
    if (!seen && world.tick % 4 === (enemy.monster === "zombie" ? 2 : 0)) {
      let best = Infinity;
      for (const candidate of Object.values(world.players)) {
        const distance = Math.hypot(
          candidate.x - enemy.x,
          candidate.y - enemy.y,
        );
        if (distance < best && sees(candidate)) {
          best = distance;
          seen = candidate;
        }
      }
    }
    targetId = seen?.id;
    const aim = seen ?? room;
    const dx = aim.x - enemy.x, dy = aim.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (seen && distance <= 0.8 && startEnemySwing(world, enemy, seen)) {
      enemy.vx = enemy.vy = 0;
    } else if (distance > 0.06) {
      moveEntity(world, enemy.id, dx, dy, speed);
    } else {
      enemy.vx = enemy.vy = 0;
    }
    return hit;
  };
}
