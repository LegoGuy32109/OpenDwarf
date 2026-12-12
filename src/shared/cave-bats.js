// @ts-check
import {
  beyondSafeApproach,
  caveRoutes,
  caveSteering,
  hiddenCaveSpawn,
} from "./cave-navigation.js";
import {
  centerTile,
  enableLocomotion,
  moveEntity,
  speedTilesPerSecond,
} from "./locomotion.js";
import { DEATH_FADE_TICKS } from "./melee.js";
import { soundsThisTick } from "./sound.js";
import {
  createStamina,
  setSprint,
  SPRINT_SECONDS,
  stepStamina,
} from "./stamina.js";
import { tileKey } from "./visibility.js";
import { addPlayer, removePlayer, TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Tile} Tile */
/** @typedef {import('./world.js').Player} Player */

const RECYCLE_TICKS = 30_000 / TICK_MS;
const REPLAN_TICKS = 500 / TICK_MS;
const WALK_SPEED = speedTilesPerSecond() / 6;
const FLIGHT_SPEED = speedTilesPerSecond(true) * 2;
const HEARING_LIMIT = 12;
// Enough entries for a full open diamond at the hearing limit.
const HEARING_BUDGET = 1 + 2 * HEARING_LIMIT * (HEARING_LIMIT + 1);

/** @param {Tile} a @param {Tile} b */
function gap(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** @param {Tile} at */
function tile(at) {
  return { x: centerTile(at.x), y: centerTile(at.y), z: at.z };
}

/** @param {Tile} at */
function key(at) {
  return tileKey(at.x, at.y, at.z);
}

/** @param {string[]} tags */
function noiseRange([kind, detail]) {
  if (kind === "step") return detail === "run" ? 8 : 4;
  if (kind === "mine" && detail === "break") return HEARING_LIMIT;
  if (kind === "zombie-ambient" || kind === "skeleton-ambient") return 10;
  return 0;
}

/** @param {World} world @param {Player} bat */
function heardNoise(world, bat) {
  const noises = soundsThisTick(world).flatMap((event) => {
    const range = noiseRange(event.tags);
    if (!range || event.source === bat.id || event.z !== bat.z) return [];
    const at = tile(event);
    return gap(at, tile(bat)) <= range ? [{ at, range }] : [];
  });
  if (!noises.length) return null;
  const steps = new Map(
    caveRoutes(world, tile(bat), HEARING_LIMIT, HEARING_BUDGET, undefined, true)
      .map((node) => [key(node), node.steps]),
  );
  let strength = -1;
  let loudest = null;
  for (const noise of noises) {
    const remaining = noise.range - (steps.get(key(noise.at)) ?? Infinity);
    if (remaining <= strength) continue;
    strength = remaining;
    loudest = noise;
  }
  return loudest;
}

/** @param {World} world @param {Tile} from @param {{at:Tile,range:number}} noise */
function refuge(world, from, { at, range }) {
  const sound = new Map(
    caveRoutes(world, at, range, HEARING_BUDGET, undefined, true)
      .map((node) => [key(node), node.steps]),
  );
  let distance = sound.get(key(from)) ?? Infinity;
  let best = null;
  for (const node of caveRoutes(world, from, HEARING_LIMIT, HEARING_BUDGET)) {
    const steps = sound.get(key(node)) ?? Infinity;
    if (steps <= distance) continue;
    distance = steps;
    best = node;
    if (steps === Infinity) break;
  }
  return best;
}

/** @param {World} world @param {Player} bat @param {()=>number} random */
export function createBatAI(world, bat, random) {
  const steer = caveSteering(world, bat);
  const stamina = createStamina();
  /** @type {Tile|null} */
  let goal = null;
  /** @type {ReturnType<typeof heardNoise>} */
  let pendingNoise = null;
  let fleeing = false;
  let nextFleePlan = 0;
  let stalled = 0;
  return () => {
    pendingNoise = heardNoise(world, bat) ?? pendingNoise;
    if (pendingNoise && world.tick >= nextFleePlan) {
      const escape = refuge(world, tile(bat), pendingNoise);
      pendingNoise = null;
      nextFleePlan = world.tick + REPLAN_TICKS;
      if (escape) {
        goal = escape;
        fleeing = true;
        stalled = 0;
      }
    }
    if ((goal && gap(bat, goal) < 0.12) || stalled >= REPLAN_TICKS) {
      goal = null;
      fleeing = false;
      stalled = 0;
    }
    if (!goal) {
      const routes = caveRoutes(world, tile(bat), 2, 13).slice(1);
      goal = routes[Math.floor(random() * routes.length)] ?? null;
    }
    const target = goal ? steer(goal) : null;
    const { x, y } = bat;
    setSprint(stamina, Boolean(fleeing && target));
    moveEntity(
      world,
      bat.id,
      target ? target.x - x : 0,
      target ? target.y - y : 0,
      stamina.sprint ? FLIGHT_SPEED : WALK_SPEED,
    );
    const moved = x !== bat.x || y !== bat.y;
    stalled = goal && !moved ? stalled + 1 : 0;
    stepStamina(stamina, moved, undefined, SPRINT_SECONDS * 3);
  };
}

/** @param {World} world @param {()=>number} [random] */
export function createCaveBats(world, random = Math.random) {
  /** @type {Player|null} */
  let bat = null;
  /** @type {ReturnType<typeof createBatAI>|null} */
  let act = null;
  let nextSpawn = 2_000 / TICK_MS;
  let farSince = 0;
  let serial = 0;
  /** @param {Player[]} actors */
  return (actors) => {
    const players = actors.filter((player) => player.health && !player.npc);
    const current = bat;
    if (current) {
      if (current.health === 0) {
        if (world.tick - (current.hitTick ?? world.tick) < DEATH_FADE_TICKS) {
          return false;
        }
      } else if (players.some((player) => gap(player, current) <= 28)) {
        farSince = 0;
        act?.();
        return false;
      } else {
        farSince ||= world.tick;
        if (world.tick - farSince < RECYCLE_TICKS) return false;
      }
      removePlayer(world, current.id);
      bat = null;
      act = null;
      farSince = 0;
      nextSpawn = world.tick + RECYCLE_TICKS;
      return true;
    }
    if (world.tick < nextSpawn) return false;
    nextSpawn = world.tick + 2_000 / TICK_MS;
    const explorer = players.find((player) =>
      beyondSafeApproach(player.x, player.y)
    );
    if (!explorer) return false;
    const candidates = caveRoutes(world, tile(explorer), 28, 1800).filter((
      at,
    ) =>
      at.steps >= 10 && gap(at, explorer) <= 22 &&
      hiddenCaveSpawn(world, at, players)
    );
    const home = candidates[Math.floor(random() * candidates.length)];
    if (!home) return false;
    bat = enableLocomotion(addPlayer(world, `cave-bat-${++serial}`, home));
    bat.npc = true;
    bat.monster = "bat";
    bat.health = 1;
    act = createBatAI(world, bat, random);
    return true;
  };
}
