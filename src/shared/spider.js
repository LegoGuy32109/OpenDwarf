// @ts-check
import {
  displaceEntity,
  moveEntity,
  speedTilesPerSecond,
} from "./locomotion.js";
import { commitEnemySwing, meleeActionLocked, swingOctant } from "./melee.js";
import { recordEntitySound } from "./sound.js";
import { createStamina, setSprint, stepStamina } from "./stamina.js";
import { TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
const WALK_SPEED = speedTilesPerSecond() * 0.8;
const LUNGE_STEP = 4 * TICK_MS / 1000;
const MAX_CHARGE = 700 / TICK_MS;
const MIN_LUNGE_CHARGE = MAX_CHARGE / 2;
export const SPIDER_RECOVERY_TICKS = 500 / TICK_MS;

/** @param {number} ticks */
export function spiderLungeReach(ticks) {
  return 1 + 2 * Math.max(0, Math.min(MAX_CHARGE, ticks)) / MAX_CHARGE;
}

/** @param {World} world @param {Player} spider @param {(x:number,y:number)=>boolean} [canEnter] */
export function createSpiderLunge(world, spider, canEnter) {
  let chargeStart = 0;
  let remaining = 0;
  let dx = 0, dy = 0;
  function stop() {
    spider.vx = spider.vy = 0;
  }
  function cancel() {
    delete spider.crouching;
    remaining = 0;
  }
  return {
    get busy() {
      return Boolean(
        spider.crouching || remaining > 0 ||
          world.tick < (spider.spiderRecoveryUntil ?? 0),
      );
    },
    charge() {
      chargeStart = world.tick;
      spider.crouching = true;
      stop();
      recordEntitySound(world, spider, ["spider-charge"]);
    },
    cancel,
    /** @param {number} octant */
    release(octant) {
      if (!spider.crouching) return;
      delete spider.crouching;
      const charge = world.tick - chargeStart;
      if (charge < MIN_LUNGE_CHARGE) {
        commitEnemySwing(world, spider, octant);
        return;
      }
      remaining = spiderLungeReach(charge);
      const angle = octant * Math.PI / 4;
      dx = Math.cos(angle);
      dy = Math.sin(angle);
      if (octant !== 2 && octant !== 6) spider.facingLeft = dx < 0;
      recordEntitySound(world, spider, ["spider-lunge"]);
    },
    step() {
      if (remaining <= 0) return;
      const distance = Math.min(LUNGE_STEP, remaining);
      const { x, y } = spider;
      const blocker = displaceEntity(
        world,
        spider,
        dx * distance,
        dy * distance,
        canEnter,
      );
      const moved = Math.hypot(spider.x - x, spider.y - y);
      remaining -= distance;
      if (remaining < 1e-8 || moved < distance - 1e-8) {
        remaining = 0;
        spider.spiderRecoveryUntil = world.tick + SPIDER_RECOVERY_TICKS;
      }
      if (blocker?.health && !blocker.npc) return blocker;
    },
  };
}

/** @param {World} world @param {Player} spider @param {{x:number,y:number}} home @param {()=>number} random @param {(x:number,y:number)=>boolean} [canEnter] */
export function createSpiderAI(world, spider, home, random, canEnter) {
  const lunge = createSpiderLunge(world, spider, canEnter);
  const stamina = createStamina();
  let releaseAt = 0;
  let nextPatrol = 0;
  let patrolX = home.x;
  let sawTarget = false;
  let nextCall = world.tick + 9_000 / TICK_MS;
  let lastCall = -Infinity;
  /** @param {Player|undefined} target @param {{x:number,y:number}} [waypoint] */
  return (target, waypoint) => {
    if (spider.sprinting) spider.sprinting = false;
    const spotted = Boolean(target) && !sawTarget;
    sawTarget = Boolean(target);
    if (
      (spotted && world.tick - lastCall >= 6_000 / TICK_MS) ||
      (!target && world.tick >= nextCall)
    ) {
      recordEntitySound(world, spider, ["spider-ambient"]);
      lastCall = world.tick;
      nextCall = world.tick + 9_000 / TICK_MS;
    }
    if (world.tick < (spider.stunUntil ?? 0)) {
      lunge.cancel();
      stepStamina(stamina, false);
      return;
    }
    if (lunge.busy) {
      stepStamina(stamina, false);
      if (spider.crouching) {
        if (!target) lunge.cancel();
        else if (world.tick >= releaseAt) {
          lunge.release(swingOctant(target.x - spider.x, target.y - spider.y));
        }
      }
      return lunge.step();
    }

    if (!target && world.tick >= nextPatrol) {
      patrolX = home.x + (patrolX <= home.x ? 1 : -1);
      nextPatrol = world.tick + 60;
    }
    const dx = (waypoint?.x ?? target?.x ?? patrolX) - spider.x;
    const dy = (waypoint?.y ?? target?.y ?? home.y) - spider.y;
    const distance = Math.hypot(dx, dy);
    const range = target
      ? Math.hypot(target.x - spider.x, target.y - spider.y)
      : Infinity;
    const lowSprint = stamina.locked || stamina.value < 0.2;
    // Bias toward quick bites in contact range. Save long charges for reachable
    // gaps when sprint is low. Roll once per attack.
    if (
      target && range <= (lowSprint ? 1.65 : 0.92) &&
      !meleeActionLocked(world, spider)
    ) {
      setSprint(stamina, false);
      const minimum = range <= 0.92 ? 4 : 9;
      const spread = minimum === 4 ? 5 : 6;
      releaseAt = world.tick + minimum + Math.floor(random() * spread);
      lunge.charge();
      return;
    }
    setSprint(stamina, Boolean(target));
    const moved = moveEntity(
      world,
      spider.id,
      distance > 0.06 ? dx : 0,
      distance > 0.06 ? dy : 0,
      WALK_SPEED * (stamina.sprint ? 2 : 1),
      stamina.sprint,
    );
    stepStamina(stamina, moved);
  };
}
