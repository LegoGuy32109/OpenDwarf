// @ts-check
import { STONE_SWORD } from "./items.js";
import { PLAYER_SIZE } from "./locomotion.js";
import { heldItem } from "./mining.js";
import { wallHit } from "./throws.js";
import { TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {{id:string,startTick:number,octant:number,kind:string}} Swing */
/** @typedef {{reach:number,arc:number,windup:number,recovery:number,damage:number,auto:boolean}} Weapon */

export const MELEE_RANGE = 1;
export const ENCOUNTER_HEALTH = 6;
export const DEATH_FADE_TICKS = 600 / TICK_MS;
export const SWING_FRAMES = 8;
export const SWING_FRAME_TICKS = 50 / TICK_MS;
export const SWING_START_DELAY = 1;
export const SWING_ANIMATION_TICKS = SWING_FRAMES * SWING_FRAME_TICKS;

/** @type {Readonly<Record<string,Weapon>>} */
export const MELEE_WEAPONS = Object.freeze({
  [STONE_SWORD]: {
    reach: 0.95,
    arc: 100,
    windup: SWING_START_DELAY + SWING_ANIMATION_TICKS / 2,
    recovery: 500 / TICK_MS,
    damage: 1,
    auto: true,
  },
});
const OCTANT_DIRECTIONS = [
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
];
export const MONSTER_HEALTH = Object.freeze({ zombie: 3, skeleton: 2 });

/** @param {number} x @param {number} y */
export function swingOctant(x, y) {
  return (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
}

/** @param {Weapon} weapon @param {number} octant */
function makeShape(weapon, octant) {
  const half = weapon.arc * Math.PI / 360;
  const center = octant * Math.PI / 4;
  const segments = Math.ceil(weapon.arc / 20);
  const points = [{ x: 0, y: 0 }];
  for (let i = 0; i <= segments; i++) {
    const angle = center - half + 2 * half * i / segments;
    points.push({
      x: Math.cos(angle) * weapon.reach,
      y: Math.sin(angle) * weapon.reach,
    });
  }
  // The two box axes reject distant bodies first. The rest are fan edge normals.
  const axes = [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    axes.push({ x: a.y - b.y, y: b.x - a.x });
  }
  const bounds = axes.map(({ x, y }) => {
    const projections = points.map((p) => p.x * x + p.y * y);
    return {
      x,
      y,
      min: Math.min(...projections),
      max: Math.max(...projections),
    };
  });
  return bounds;
}
const shapes = new Map(
  Object.entries(MELEE_WEAPONS).map(([kind, weapon]) => [
    kind,
    Array.from({ length: 8 }, (_, octant) => makeShape(weapon, octant)),
  ]),
);

/** @param {World} world @param {Player} player @param {Player} target @param {string} kind @param {number} octant */
function hits(world, player, target, kind, octant) {
  if (player.z !== target.z) return false;
  const x = target.x - player.x, y = target.y - player.y;
  const distance = Math.hypot(x, y);
  if (distance > MELEE_RANGE + 1e-9) return false;
  const half = (target.size ?? PLAYER_SIZE) / 2;
  const bounds = shapes.get(kind)?.[octant];
  if (
    !bounds || bounds.some((axis) => {
      const center = x * axis.x + y * axis.y;
      const radius = half * (Math.abs(axis.x) + Math.abs(axis.y));
      return center + radius < axis.min || center - radius > axis.max;
    })
  ) return false;
  return distance === 0 || !wallHit(world, {
    x: player.x,
    y: player.y,
    z: player.z,
    dx: x / distance,
    dy: y / distance,
  }, distance);
}

/** @param {Swing} swing */
export function swingRecoveryStart(swing) {
  return swing.startTick + SWING_START_DELAY + SWING_ANIMATION_TICKS;
}

/** @param {Swing} swing @param {number} tick */
export function swingLocked(swing, tick) {
  return tick < swingRecoveryStart(swing) + MELEE_WEAPONS[swing.kind].recovery;
}

/** @param {World} world @param {Player} player */
export function meleeActionLocked(world, player) {
  const swing = actions.get(player)?.swing;
  return Boolean(swing && swingLocked(swing, world.tick));
}

/** @type {WeakMap<Player,{preparedUntil:number,swing:Swing|null,manual:boolean}>} */
const actions = new WeakMap();

/** @param {Player} player */
function stateOf(player) {
  let state = actions.get(player);
  if (!state) {
    state = { preparedUntil: 0, swing: null, manual: false };
    actions.set(player, state);
  }
  return state;
}

/** @param {World} world @param {Player} player */
function readyWeapon(world, player) {
  if (!player.hotbar || player.hotbar.pending || player.z !== world.planeZ) {
    return null;
  }
  const kind = heldItem(player);
  return Object.hasOwn(MELEE_WEAPONS, kind) ? kind : null;
}

/** @param {World} world @param {Player} player */
export function prepareSwing(world, player) {
  if (!readyWeapon(world, player) || meleeActionLocked(world, player)) {
    return { ok: false };
  }
  stateOf(player).preparedUntil = world.tick + 10;
  return { ok: true };
}

/** @param {Player} player */
export function cancelPreparation(player) {
  const state = actions.get(player);
  if (state) state.preparedUntil = 0;
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {string} kind @param {number} octant @param {boolean} [manual] */
function startSwing(world, player, kind, octant, manual = false) {
  const state = stateOf(player);
  if (meleeActionLocked(world, player)) {
    return { ok: false, reason: "recovering" };
  }
  state.swing = { id: player.id, kind, startTick: world.tick, octant };
  state.manual = manual;
  const facing = OCTANT_DIRECTIONS[octant];
  player.facing = facing;
  if (facing.x) player.facingLeft = facing.x < 0;
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {number|null} octant */
export function releaseSwing(world, player, octant) {
  const state = stateOf(player);
  if (state.preparedUntil <= world.tick) return { ok: false };
  cancelPreparation(player);
  const kind = readyWeapon(world, player);
  if (!kind) return { ok: false };
  const facing = player.facing ?? { x: 0, y: 1 };
  return startSwing(
    world,
    player,
    kind,
    octant ?? swingOctant(facing.x, facing.y),
    true,
  );
}

/** @param {World} world @param {Player} player @param {Player[]} monsters @param {string} kind */
function nearestOctant(world, player, monsters, kind) {
  let best = Infinity;
  /** @type {string|null} */
  let id = null;
  let octant = -1;
  for (const target of monsters) {
    if (!target.health) continue;
    const x = target.x - player.x, y = target.y - player.y;
    if (target.z !== player.z) continue;
    const squared = x * x + y * y;
    if (squared > MELEE_RANGE ** 2 + 1e-9) continue;
    if (squared > best || (squared === best && id && target.id >= id)) continue;
    const direction = swingOctant(x, y);
    if (!hits(world, player, target, kind, direction)) continue;
    best = squared;
    id = target.id;
    octant = direction;
  }
  return octant;
}

/** @param {World} world @param {Player} enemy @param {Player} target */
export function startEnemySwing(world, enemy, target) {
  if (!enemy.monster) return false;
  const octant = swingOctant(target.x - enemy.x, target.y - enemy.y);
  return hits(world, enemy, target, STONE_SWORD, octant) &&
    startSwing(world, enemy, STONE_SWORD, octant).ok;
}

/** @param {Player} attacker @param {Player} target @param {boolean} manual */
function canHit(attacker, target, manual) {
  if (attacker === target || !target.health) return false;
  if (attacker.monster) return !target.npc;
  // Auto-attacks acquire monsters. PvP requires a manual swing.
  return Boolean(target.monster || (manual && !target.npc));
}

/** @param {Player} player */
function resetMelee(player) {
  actions.delete(player);
}

/** @param {World} world */
export function stepMelee(world) {
  const entities = Object.values(world.players);
  const monsters = entities.filter((player) => player.monster);
  /** @type {Map<Player,number>} */
  const damage = new Map();
  for (const player of entities) {
    if (player.health === 0) continue;
    const state = actions.get(player);
    const swing = state?.swing;
    if (state && swing) {
      const weapon = MELEE_WEAPONS[swing.kind];
      if (world.tick === swing.startTick + weapon.windup) {
        for (const target of entities) {
          if (
            canHit(player, target, state.manual) &&
            hits(world, player, target, swing.kind, swing.octant)
          ) {
            damage.set(target, (damage.get(target) ?? 0) + weapon.damage);
          }
        }
      }
      if (swingLocked(swing, world.tick)) continue;
      state.swing = null;
    }
    if (player.npc) continue;
    const kind = readyWeapon(world, player);
    if (!kind) {
      if (state) state.preparedUntil = 0;
      continue;
    }
    if (
      (state?.preparedUntil ?? 0) > world.tick || world.tick % 2 ||
      !MELEE_WEAPONS[kind].auto
    ) continue;
    const octant = nearestOctant(world, player, monsters, kind);
    if (octant >= 0) startSwing(world, player, kind, octant);
  }

  // Resolve both sides of simultaneous strikes before marking bodies defeated.
  for (const [target, amount] of damage) {
    target.health = Math.max(0, (target.health ?? 0) - amount);
    target.hitTick = world.tick;
    if (target.health === 0) {
      target.vx = target.vy = 0;
      target.move = null;
      resetMelee(target);
    }
  }
  return damage.size > 0;
}

/** @param {World} world @returns {Swing[]} */
export function swingEntries(world) {
  return Object.values(world.players).flatMap((player) => {
    const swing = actions.get(player)?.swing;
    return swing ? [swing] : [];
  });
}
