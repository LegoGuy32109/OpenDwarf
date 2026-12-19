// @ts-check
import { recordEntitySound } from "./sound.js";
import { STONE_SWORD } from "./items.js";
import { displaceEntity, PLAYER_SIZE } from "./locomotion.js";
import { heldItem } from "./mining.js";
import { wallHit } from "./throws.js";
import { TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {{id:string,startTick:number,octant:number,kind:string,timed?:boolean}} Swing */
/** @typedef {{reach:number,arc:number,windup:number,recovery:number,damage:number,auto:boolean}} Weapon */

const HURTBOX_PADDING = 2 / 16;
export const ENCOUNTER_HEALTH = 6;
export const DEATH_FADE_TICKS = 600 / TICK_MS;
export const CRIT_STUN_TICKS = 750 / TICK_MS;
const CRIT_KNOCKBACK_DISTANCE = 0.5;
export const SWING_FRAMES = 8;
export const SWING_FRAME_TICKS = 50 / TICK_MS;
export const SWING_START_DELAY = 1;
export const SWING_ANIMATION_TICKS = SWING_FRAMES * SWING_FRAME_TICKS;
export const MELEE_CHARGE_FRAMES = 9;
export const MELEE_CHARGE_FRAME_TICKS = 100 / 1.5 / TICK_MS;
export const MELEE_CHARGE_WINDOW_TICKS = 200 / TICK_MS;
const CHARGE_FULL_TICKS = Math.ceil(
  (MELEE_CHARGE_FRAMES - 1) * MELEE_CHARGE_FRAME_TICKS,
);
const AIM_LEASE_TICKS = 10;

/** @param {number} elapsedTicks */
export function timedMeleeRelease(elapsedTicks) {
  return elapsedTicks >= CHARGE_FULL_TICKS &&
    elapsedTicks < CHARGE_FULL_TICKS + MELEE_CHARGE_WINDOW_TICKS;
}

export const ENEMY_PUNCH = "punch";
const SWING_TIMING = {
  windup: SWING_START_DELAY + SWING_ANIMATION_TICKS / 2,
  recovery: 500 / TICK_MS,
};

/** @type {Readonly<Record<string,Weapon>>} */
export const MELEE_WEAPONS = Object.freeze({
  [STONE_SWORD]: {
    ...SWING_TIMING,
    reach: 0.95,
    arc: 100,
    damage: 1,
    auto: true,
  },
  [ENEMY_PUNCH]: {
    ...SWING_TIMING,
    reach: 0.65,
    arc: 100,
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
export const MONSTER_HEALTH = Object.freeze({
  zombie: 3,
  skeleton: 2,
  spider: 3,
});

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
  // Midpoint of the outer edge along the swing's centerline.
  const start = points[1 + Math.floor(segments / 2)];
  const end = points[1 + Math.ceil(segments / 2)];
  const apex = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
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
  return { points, bounds, apex };
}
const shapes = new Map(
  Object.entries(MELEE_WEAPONS).map(([kind, weapon]) => [
    kind,
    Array.from({ length: 8 }, (_, octant) => makeShape(weapon, octant)),
  ]),
);

/** @param {string} kind @param {number} octant @returns {ReadonlyArray<{x:number,y:number}>} */
export function swingOutline(kind, octant) {
  return shapes.get(kind)?.[octant]?.points ?? [];
}

/** @param {Swing} swing */
export function swingApex(swing) {
  return shapes.get(swing.kind)?.[swing.octant]?.apex;
}

/** @param {Player} player */
export function hurtboxHalfSize(player) {
  return (player.size ?? PLAYER_SIZE) / 2 + HURTBOX_PADDING;
}

/** @param {World} world @param {Player} player @param {Player} target @param {string} kind @param {number} octant */
function hits(world, player, target, kind, octant) {
  if (player.z !== target.z) return false;
  const x = target.x - player.x, y = target.y - player.y;
  const half = hurtboxHalfSize(target);
  const bounds = shapes.get(kind)?.[octant]?.bounds;
  if (
    !bounds || bounds.some((axis) => {
      const center = x * axis.x + y * axis.y;
      const radius = half * (Math.abs(axis.x) + Math.abs(axis.y));
      return center + radius < axis.min || center - radius > axis.max;
    })
  ) return false;
  const distance = Math.hypot(x, y);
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

/** @typedef {"auto"|"manual"|"timed"} SwingMode */
/** @type {WeakMap<Player,{aimUntil:number,preparation:{startTick:number,until:number}|null,swing:Swing|null,mode:SwingMode}>} */
const actions = new WeakMap();

/** @param {Player} player */
function stateOf(player) {
  let state = actions.get(player);
  if (!state) {
    state = { aimUntil: 0, preparation: null, swing: null, mode: "auto" };
    actions.set(player, state);
  }
  return state;
}

/** @param {World} world @param {Player} player */
function readyWeapon(world, player) {
  if (
    player.hotbar?.pending ||
    (world.floorStyle !== "tutorial-world" && player.z !== world.planeZ)
  ) {
    return null;
  }
  const kind = heldItem(player);
  return Object.hasOwn(MELEE_WEAPONS, kind) ? kind : null;
}

/** @param {World} world @param {Player} player @param {boolean} active */
export function setMeleeAim(world, player, active) {
  if (active) {
    if (!readyWeapon(world, player)) return { ok: false };
    stateOf(player).aimUntil = world.tick + AIM_LEASE_TICKS;
  } else {
    const state = actions.get(player);
    if (state) state.aimUntil = 0;
  }
  return { ok: true };
}

/** @param {World} world @param {Player} player */
export function prepareSwing(world, player) {
  if (!readyWeapon(world, player) || meleeActionLocked(world, player)) {
    return { ok: false };
  }
  const state = stateOf(player);
  if (!state.preparation || state.preparation.until <= world.tick) {
    state.preparation = {
      startTick: world.tick,
      until: world.tick + AIM_LEASE_TICKS,
    };
  } else {
    state.preparation.until = world.tick + AIM_LEASE_TICKS;
  }
  return { ok: true };
}

/** @param {Player} player */
export function cancelPreparation(player) {
  const state = actions.get(player);
  if (state) state.preparation = null;
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {string} kind @param {number} octant @param {SwingMode} [mode] */
function startSwing(world, player, kind, octant, mode = "auto") {
  const state = stateOf(player);
  if (meleeActionLocked(world, player)) {
    return { ok: false, reason: "recovering" };
  }
  state.swing = {
    id: player.id,
    kind,
    startTick: world.tick,
    octant,
    ...(mode === "timed" ? { timed: true } : {}),
  };
  state.mode = mode;
  const facing = OCTANT_DIRECTIONS[octant];
  player.facing = facing;
  if (facing.x) player.facingLeft = facing.x < 0;
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {number|null} octant */
export function releaseSwing(world, player, octant) {
  const preparation = actions.get(player)?.preparation;
  if (!preparation || preparation.until <= world.tick) return { ok: false };
  cancelPreparation(player);
  const kind = readyWeapon(world, player);
  if (!kind) return { ok: false };
  const facing = player.facing ?? { x: 0, y: 1 };
  return startSwing(
    world,
    player,
    kind,
    octant ?? swingOctant(facing.x, facing.y),
    timedMeleeRelease(world.tick - preparation.startTick) ? "timed" : "manual",
  );
}

/** @param {World} world @param {Player} player @param {Player[]} targets @param {string} kind */
function nearestOctant(world, player, targets, kind) {
  let best = Infinity;
  /** @type {string|null} */
  let id = null;
  let octant = -1;
  for (const target of targets) {
    if (!canHit(player, target, false)) continue;
    const x = target.x - player.x, y = target.y - player.y;
    if (target.z !== player.z) continue;
    const squared = x * x + y * y;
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
  const octant = swingOctant(target.x - enemy.x, target.y - enemy.y);
  return hits(world, enemy, target, ENEMY_PUNCH, octant) &&
    commitEnemySwing(world, enemy, octant);
}

/** Start an attack that is already aimed, even if the target moved out of reach.
 * @param {World} world @param {Player} enemy @param {number} octant
 */
export function commitEnemySwing(world, enemy, octant) {
  return Boolean(enemy.monster && enemy.monster !== "bat") &&
    startSwing(world, enemy, ENEMY_PUNCH, octant).ok;
}

/** @param {Player} attacker @param {Player} target @param {boolean} manual */
function canHit(attacker, target, manual) {
  if (attacker === target) return false;
  if (target.role === "training-dummy") return !attacker.npc;
  if (!target.health) return false;
  if (attacker.monster) return !target.npc;
  if (target.monster === "bat") return manual;
  // Auto-attacks acquire monsters. PvP requires a manual swing.
  return Boolean(target.monster || (manual && !target.npc));
}

/** @param {Player} player */
function resetMelee(player) {
  actions.delete(player);
}

/** @param {World} world @param {boolean} [combatAudio] @param {Player[]} [contactHits] */
export function stepMelee(world, combatAudio = false, contactHits = []) {
  const entities = Object.values(world.players);
  const targets = entities.filter((player) =>
    player.monster || player.role === "training-dummy"
  );
  /** @type {Map<Player,number>} */
  const damage = new Map();
  for (const target of contactHits) {
    damage.set(target, (damage.get(target) ?? 0) + 1);
  }
  /** @type {Map<Player,{x:number,y:number}>} */
  const knockbacks = new Map();
  for (const player of entities) {
    if (player.health === 0) continue;
    const state = actions.get(player);
    const swing = state?.swing;
    if (state && swing) {
      const weapon = MELEE_WEAPONS[swing.kind];
      if (combatAudio && world.tick === swing.startTick + SWING_START_DELAY) {
        recordEntitySound(world, player, ["sword-swing"], true);
      }
      if (world.tick === swing.startTick + weapon.windup) {
        const amount = weapon.damage + (swing.timed ? 1 : 0);
        let landed = false;
        for (const target of entities) {
          if (
            canHit(player, target, state.mode !== "auto") &&
            hits(world, player, target, swing.kind, swing.octant)
          ) {
            damage.set(target, (damage.get(target) ?? 0) + amount);
            landed = true;
            if (swing.timed && !knockbacks.has(target)) {
              const x = target.x - player.x;
              const y = target.y - player.y;
              knockbacks.set(
                target,
                x || y ? { x, y } : OCTANT_DIRECTIONS[swing.octant],
              );
            }
          }
        }
        if (landed) {
          player.attackHitTick = world.tick;
          if (swing.timed) player.critTick = world.tick;
        }
        if (combatAudio && landed) {
          recordEntitySound(
            world,
            player,
            swing.timed ? ["sword-hit", "timed"] : ["sword-hit"],
            true,
          );
        }
      }
      if (swingLocked(swing, world.tick)) continue;
      state.swing = null;
    }
    if (player.npc) continue;
    const kind = readyWeapon(world, player);
    if (!kind) {
      if (state) {
        state.aimUntil = 0;
        state.preparation = null;
      }
      continue;
    }
    if (
      (state && Math.max(state.aimUntil, state.preparation?.until ?? 0) >
          world.tick) ||
      world.tick % 2 ||
      !MELEE_WEAPONS[kind].auto
    ) continue;
    const octant = nearestOctant(world, player, targets, kind);
    if (octant >= 0) startSwing(world, player, kind, octant);
  }

  // Resolve both sides of simultaneous strikes before marking bodies defeated.
  for (const [target, amount] of damage) {
    target.hitTick = world.tick;
    if (target.role === "training-dummy") continue;
    if (!target.npc) target.healthBeforeHit = target.health;
    target.health = Math.max(0, (target.health ?? 0) - amount);
    if (combatAudio) {
      const cue = target.monster
        ? `${target.monster}-${target.health ? "hurt" : "death"}`
        : "dwarf-hurt";
      recordEntitySound(world, target, [cue], !target.monster);
    }
    if (target.health === 0) {
      target.vx = target.vy = 0;
      target.move = null;
      resetMelee(target);
    }
  }
  for (const [target, direction] of knockbacks) {
    if (target.role === "training-dummy") {
      target.stunUntil = world.tick + CRIT_STUN_TICKS;
      continue;
    }
    if (target.health) target.stunUntil = world.tick + CRIT_STUN_TICKS;
    const scale = CRIT_KNOCKBACK_DISTANCE /
      Math.hypot(direction.x, direction.y);
    displaceEntity(world, target, direction.x * scale, direction.y * scale);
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
