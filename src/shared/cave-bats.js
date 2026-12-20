// @ts-check
import {
  beyondSafeApproach,
  caveRoutes,
  caveSpawnFilter,
  caveSteering,
} from "./cave-navigation.js";
import {
  centerTile,
  enableLocomotion,
  moveEntity,
  speedTilesPerSecond,
} from "./locomotion.js";
import { DEATH_FADE_TICKS } from "./melee.js";
import {
  createStepTracker,
  recordEntitySound,
  recordEntitySteps,
  soundsThisTick,
} from "./sound.js";
import {
  createStamina,
  setSprint,
  SPRINT_SECONDS,
  stepStamina,
} from "./stamina.js";
import { tileKey } from "./visibility.js";
import { addPlayer, isSolid, removePlayer, TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Tile} Tile */
/** @typedef {import('./world.js').Player} Player */

const RECYCLE_TICKS = 30_000 / TICK_MS;
const REPLAN_TICKS = 500 / TICK_MS;
const WALK_SPEED = speedTilesPerSecond() / 6;
const FLIGHT_SPEED = speedTilesPerSecond(true) * 2;
const HEARING_LIMIT = 12;
const ESCAPE_DISTANCE = 24;
const OCTANTS = [
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
];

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

/** @param {number} radius */
function routeBudget(radius) {
  return 1 + 2 * radius * (radius + 1);
}

/** @param {string[]} tags */
function noiseRange([kind, detail]) {
  if (kind === "step" || kind === "spider-step") {
    return detail === "run" ? 8 : 4;
  }
  if (kind === "mine" && detail === "break") return HEARING_LIMIT;
  if (
    kind === "zombie-ambient" || kind === "skeleton-ambient" ||
    kind === "spider-ambient"
  ) return 10;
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
    caveRoutes(
      world,
      tile(bat),
      HEARING_LIMIT,
      routeBudget(HEARING_LIMIT),
      undefined,
      true,
    )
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

/** @param {World} world @param {Tile} source */
function escapeDistances(world, source) {
  return new Map(
    caveRoutes(
      world,
      source,
      ESCAPE_DISTANCE,
      routeBudget(ESCAPE_DISTANCE),
      undefined,
      true,
    )
      .map((node) => [key(node), node.steps]),
  );
}

/** @param {World} world @param {Tile} from @param {Map<string,number>} distances */
function escapeGoal(world, from, distances) {
  /** @type {Tile|null} */
  let goal = null;
  caveRoutes(
    world,
    from,
    ESCAPE_DISTANCE,
    routeBudget(ESCAPE_DISTANCE),
    (at) => {
      if (!at.steps || (distances.get(key(at)) ?? Infinity) < ESCAPE_DISTANCE) {
        return false;
      }
      goal = at;
      return true;
    },
  );
  return goal;
}

/** @param {World} world @param {Tile} from @param {Map<string,number>} distances @param {{x:number,y:number}|undefined} previous @param {()=>number} random */
function chooseFlightDirection(world, from, distances, previous, random) {
  const { x, y, z } = from;
  const open = OCTANTS.filter((direction) => {
    const dx = direction.x, dy = direction.y;
    return (dx !== previous?.x || dy !== previous?.y) &&
      beyondSafeApproach(x + dx, y + dy) &&
      !isSolid(world, x + dx, y + dy, z) &&
      (!dx || !dy ||
        (!isSolid(world, x + dx, y, z) && !isSolid(world, x, y + dy, z)));
  });
  // In a passage with no room to turn, reversing is still a valid escape.
  const turns = open.filter(({ x, y }) =>
    x !== -(previous?.x ?? 0) || y !== -(previous?.y ?? 0)
  );
  const candidates = turns.length ? turns : open;
  const currentDistance = distances.get(key(from)) ?? Infinity;
  const away = candidates.filter((direction) =>
    (distances.get(tileKey(x + direction.x, y + direction.y, z)) ?? Infinity) >=
      currentDistance
  );
  const choices = away.length ? away : candidates;
  return choices[Math.floor(random() * choices.length)] ?? null;
}

/** @param {World} world @param {Player} bat @param {()=>number} random */
export function createBatAI(world, bat, random) {
  const steer = caveSteering(world, bat);
  const stamina = createStamina();
  const groundSteps = createStepTracker();
  /** @type {Tile|null} */
  let source = null;
  /** @type {Tile|null} */
  let goal = null;
  /** @type {{x:number,y:number}|null} */
  let heading = null;
  /** @type {ReturnType<typeof heardNoise>} */
  let pendingNoise = null;
  /** @type {Map<string,number>} */
  let distances = new Map();
  let spookedUntil = 0;
  let nextPlan = 0;
  let turnUntil = 0;
  let nextChirp = 0;
  let nextFlap = 0;
  let flying = false;

  function perch() {
    source = null;
    goal = null;
    heading = null;
    pendingNoise = null;
    spookedUntil = 0;
    turnUntil = 0;
    flying = false;
    groundSteps.x = NaN;
    bat.vx = bat.vy = 0;
    setSprint(stamina, false);
  }

  return () => {
    const noise = heardNoise(world, bat);
    if (noise) {
      const duration = (4_000 + 500 * noise.range) / TICK_MS;
      pendingNoise = noise;
      if (!spookedUntil) {
        nextPlan = world.tick;
      }
      spookedUntil = Math.max(spookedUntil, world.tick + duration);
    } else if (
      spookedUntil && (world.tick >= spookedUntil ||
        (goal && world.tick >= turnUntil && gap(bat, goal) < 0.12))
    ) {
      perch();
    }
    if (!spookedUntil) {
      stepStamina(stamina, false);
      return;
    }
    const at = tile(bat);
    if (pendingNoise && world.tick >= nextPlan) {
      const origin = pendingNoise.at;
      const redirect = source !== null;
      const terrainChanged = pendingNoise.range === HEARING_LIMIT;
      pendingNoise = null;
      nextPlan = world.tick + REPLAN_TICKS;
      if (!source || key(source) !== key(origin) || terrainChanged) {
        source = origin;
        distances = escapeDistances(world, source);
      }
      goal = escapeGoal(world, at, distances);
      if (redirect) {
        heading = chooseFlightDirection(
          world,
          at,
          distances,
          bat.facing,
          random,
        );
        turnUntil = heading ? nextPlan : 0;
      }
    }
    const target = goal && world.tick >= turnUntil ? steer(goal) : null;
    if (!target) {
      heading ??= chooseFlightDirection(
        world,
        at,
        distances,
        undefined,
        random,
      );
    }
    const direction = target
      ? { x: target.x - bat.x, y: target.y - bat.y }
      : heading;
    const { x, y } = bat;
    setSprint(stamina, Boolean(direction));
    const sprinting = stamina.sprint;
    moveEntity(
      world,
      bat.id,
      direction?.x ?? 0,
      direction?.y ?? 0,
      sprinting ? FLIGHT_SPEED : WALK_SPEED,
    );
    const moved = x !== bat.x || y !== bat.y;
    const hitObstacle = direction && (!moved ||
      (!target && direction.x && direction.y && (x === bat.x || y === bat.y)));
    if (hitObstacle) {
      goal = null;
      heading = chooseFlightDirection(world, at, distances, bat.facing, random);
    }
    if (sprinting && moved) {
      if (!flying) {
        flying = true;
        groundSteps.x = NaN;
        recordEntitySound(world, bat, ["bat-takeoff"]);
        nextChirp = world.tick + (1_500 + random() * 1_500) / TICK_MS;
        nextFlap = world.tick + 3;
      } else if (world.tick >= nextChirp) {
        recordEntitySound(world, bat, ["bat-chirp"]);
        nextChirp = world.tick + (1_500 + random() * 1_500) / TICK_MS;
      }
      if (world.tick >= nextFlap) {
        recordEntitySound(world, bat, ["bat-flap"]);
        nextFlap = world.tick + 350 / TICK_MS;
      }
    } else if (stamina.locked) {
      recordEntitySteps(world, bat, groundSteps, false);
    }
    stepStamina(stamina, moved, undefined, SPRINT_SECONDS * 3);
    if (sprinting && stamina.locked) perch();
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
    const hidden = caveSpawnFilter(world, players);
    const candidates = caveRoutes(world, tile(explorer), 28, 1800).filter((
      at,
    ) =>
      at.steps >= 10 && gap(at, explorer) <= 22 &&
      hidden(at)
    );
    const home = candidates[Math.floor(random() * candidates.length)];
    if (!home) return false;
    bat = enableLocomotion(
      addPlayer(world, `cave-bat-${++serial}`, home, true),
    );
    bat.npc = true;
    bat.monster = "bat";
    bat.health = 1;
    act = createBatAI(world, bat, random);
    return true;
  };
}
