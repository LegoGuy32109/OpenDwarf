// @ts-check
import { centerTile, moveEntity, speedTilesPerSecond } from "./locomotion.js";
import { meleeActionLocked, startEnemySwing } from "./melee.js";
import { createSpiderAI } from "./spider.js";
import { recordEntitySound } from "./sound.js";
import { TICK_MS } from "./world.js";
import { FOV_RADIUS, hasLineOfSight } from "./visibility.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {typeof import('./encounter-rooms.js').ENCOUNTER_ROOMS[keyof typeof import('./encounter-rooms.js').ENCOUNTER_ROOMS]} Room */

/** @param {Room} room @param {Player} player */
function inside(room, player) {
  const x = centerTile(player.x), y = centerTile(player.y);
  return x >= room.minX && x <= room.maxX && y >= room.minY && y <= room.maxY;
}

/** @param {World} world @param {Player} enemy @param {Room} room @param {boolean} [combatAudio] @param {()=>number} [random] */
export function createEncounterAI(
  world,
  enemy,
  room,
  combatAudio = false,
  random = Math.random,
) {
  const spider = enemy.monster === "spider"
    ? createSpiderAI(world, enemy, room, random)
    : null;
  const speed = speedTilesPerSecond() *
    (enemy.monster === "zombie" ? 2 / 3 : 4 / 5);
  /** @type {string|undefined} */
  let targetId;
  let nextGrowl = world.tick + 3000 / TICK_MS;
  let lastGrowl = -Infinity;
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
    const target = targetId ? world.players[targetId] : undefined;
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
    if (spider) {
      targetId = seen?.id;
      return spider(seen);
    }
    const spotted = seen && seen.id !== targetId;
    const idleGrowl = enemy.monster === "zombie" && !seen &&
      world.tick >= nextGrowl;
    if (
      combatAudio && (spotted || idleGrowl) &&
      world.tick - lastGrowl >= 6000 / TICK_MS
    ) {
      const cue = enemy.monster === "skeleton"
        ? "skeleton-ambient"
        : "zombie-ambient";
      recordEntitySound(world, enemy, [cue]);
      lastGrowl = world.tick;
      nextGrowl = world.tick + 8500 / TICK_MS;
    }
    targetId = seen?.id;
    const aim = seen ?? room;
    const dx = aim.x - enemy.x, dy = aim.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0.06) {
      moveEntity(world, enemy.id, dx, dy, speed);
    } else {
      enemy.vx = enemy.vy = 0;
    }
    // Movement can turn independently of the octant retained by an active swing.
    if (seen && world.tick % 2 === 0 && !meleeActionLocked(world, enemy)) {
      startEnemySwing(world, enemy, seen);
    }
  };
}
