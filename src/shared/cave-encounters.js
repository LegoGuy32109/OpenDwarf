// @ts-check
import {
  beyondSafeApproach,
  caveRoutes,
  caveSteering,
} from "./cave-navigation.js";
import {
  centerTile,
  enableLocomotion,
  moveEntity,
  speedTilesPerSecond,
} from "./locomotion.js";
import {
  DEATH_FADE_TICKS,
  meleeActionLocked,
  MONSTER_HEALTH,
  startEnemySwing,
} from "./melee.js";
import { createSpiderAI } from "./spider.js";
import {
  FOV_RADIUS,
  hasLineOfSight,
  visibilityPosition,
} from "./visibility.js";
import { addPlayer, removePlayer, TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {import('./world.js').Tile} Tile */
/** @typedef {keyof typeof MONSTER_HEALTH} Species */

const SPAWN_INTERVAL = 2000 / TICK_MS;
const QUIET_PERIOD = 30000 / TICK_MS;
const SIGHT_MEMORY = 2000 / TICK_MS;

/** @param {Tile} a @param {Tile} b */
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** @param {Tile} at */
function tile(at) {
  return { x: centerTile(at.x), y: centerTile(at.y), z: at.z };
}

/** @param {World} world @param {Player} enemy @param {Tile} home @param {()=>number} random */
function caveMob(world, enemy, home, random) {
  const steer = caveSteering(world, enemy);
  const spider = enemy.monster === "spider"
    ? createSpiderAI(world, enemy, home, random, beyondSafeApproach)
    : null;
  const speed = speedTilesPerSecond() *
    (enemy.monster === "zombie" ? 2 / 3 : 0.8);
  /** @type {Tile|undefined} */
  let lastSeen;
  let forgetAt = 0;
  let patrolAt = world.tick + 3 * 1000 / TICK_MS;
  let patrol = home;
  /** @param {Player[]} players */
  return (players) => {
    /** @type {Player|undefined} */
    let target;
    for (const player of players) {
      if (
        player.z !== enemy.z || !beyondSafeApproach(player.x, player.y) ||
        distance(player, enemy) > FOV_RADIUS ||
        (target && distance(player, enemy) >= distance(target, enemy)) ||
        !hasLineOfSight(world, tile(enemy), tile(player))
      ) continue;
      target = player;
    }
    if (target) {
      lastSeen = { x: target.x, y: target.y, z: target.z };
      forgetAt = world.tick + SIGHT_MEMORY;
    } else if (
      world.tick >= forgetAt ||
      (lastSeen && distance(enemy, lastSeen) <= 0.1)
    ) {
      lastSeen = undefined;
    }
    if (!lastSeen && world.tick >= patrolAt) {
      patrolAt = world.tick + 3 * 1000 / TICK_MS;
      const paths = caveRoutes(world, home, 3, 28);
      patrol = paths[Math.floor(random() * paths.length)];
    }
    const goal = target ?? lastSeen ??
      (distance(enemy, home) <= 4 ? patrol : home);
    const step = steer(goal);
    if (spider) return spider(target, step ?? enemy);
    const dx = (step?.x ?? enemy.x) - enemy.x;
    const dy = (step?.y ?? enemy.y) - enemy.y;
    const moving = Math.hypot(dx, dy) > 0.08;
    moveEntity(world, enemy.id, moving ? dx : 0, moving ? dy : 0, speed);
    if (target && world.tick % 2 === 0 && !meleeActionLocked(world, enemy)) {
      startEnemySwing(world, enemy, target);
    }
  };
}

/** @param {World} world @param {Tile} at @param {Player[]} players */
function hiddenSpawn(world, at, players) {
  return !players.some((player) => {
    if (player.z !== at.z) return false;
    const gap = distance(player, at);
    return gap < 8 || (gap <= FOV_RADIUS &&
      hasLineOfSight(world, visibilityPosition(player, world.tick), at));
  }) && !Object.values(world.players).some((entity) =>
    entity.health !== 0 && entity.z === at.z && distance(entity, at) < 0.8
  );
}

/** @param {World} world @param {()=>number} [random] */
export function createCaveEncounters(world, random = Math.random) {
  /** @type {Map<string,{act:ReturnType<typeof caveMob>,farSince:number|null}>} */
  const active = new Map();
  let nextSpawn = SPAWN_INTERVAL;
  let serial = 0;
  /** @param {Tile} at @param {Species} species */
  function spawn(at, species) {
    const id = `cave-${species}-${++serial}`;
    const mob = enableLocomotion(addPlayer(world, id, at));
    mob.npc = true;
    mob.monster = species;
    mob.name = species[0].toUpperCase() + species.slice(1);
    mob.health = MONSTER_HEALTH[species];
    active.set(id, { act: caveMob(world, mob, at, random), farSince: null });
  }
  /** @param {Player[]} actors @param {Player[]} contactHits */
  return (actors, contactHits) => {
    const players = actors.filter((actor) => actor.health && !actor.npc);
    let changed = false;
    for (const [id, state] of active) {
      const mob = world.players[id];
      if (
        mob?.health === 0 &&
        world.tick - (mob.hitTick ?? world.tick) < DEATH_FADE_TICKS
      ) continue;
      if (mob?.health) {
        const nearby = players.some((player) => distance(player, mob) <= 28);
        state.farSince = nearby ? null : state.farSince ?? world.tick;
        if (
          state.farSince === null || world.tick - state.farSince < QUIET_PERIOD
        ) {
          if (nearby) {
            const hit = state.act(players);
            if (hit) contactHits.push(hit);
          }
          continue;
        }
      }
      removePlayer(world, id);
      active.delete(id);
      nextSpawn = world.tick + QUIET_PERIOD;
      changed = true;
    }
    if (active.size || world.tick < nextSpawn) return changed;
    nextSpawn = world.tick + SPAWN_INTERVAL;
    const explorers = players.filter((player) =>
      beyondSafeApproach(player.x, player.y)
    );
    if (!explorers.length) return changed;
    const player = explorers[Math.floor(random() * explorers.length)];
    const candidates = caveRoutes(world, tile(player), 28, 1800).filter((at) =>
      at.steps >= 10 && distance(at, player) <= 22 &&
      hiddenSpawn(world, at, players)
    );
    if (!candidates.length) return changed;
    const home = candidates[Math.floor(random() * candidates.length)];
    spawn(home, random() < 0.5 ? "skeleton" : "zombie");
    const partners = caveRoutes(world, home, 3, 30).filter((at) =>
      at.steps >= 2 && hiddenSpawn(world, at, players)
    );
    if (partners.length) {
      const partner = partners[Math.floor(random() * partners.length)];
      spawn(
        partner,
        random() < 0.2 ? "spider" : random() < 0.5 ? "skeleton" : "zombie",
      );
    }
    return true;
  };
}
