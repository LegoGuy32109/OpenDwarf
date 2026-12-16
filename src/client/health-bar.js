// @ts-check
import { ENCOUNTER_HEALTH } from "../shared/melee.js";
import { TICK_MS } from "../shared/world.js";

export const HEALTH_BAR_FRAMES = 33;
const EMPTY = HEALTH_BAR_FRAMES - 1;
const FRAME_MS = 100;
const FIRST_HIT_MS = 5000;
const DISPLAY_GROWTH_PER_HP = 1.5;
const FADE_MS = 300;
const LOW_HEALTH_OPACITY = 0.25;

/** @param {number} health */
function frameFor(health) {
  return Math.round(
    EMPTY * (1 - Math.min(health, ENCOUNTER_HEALTH) / ENCOUNTER_HEALTH),
  );
}

/** @param {import('../shared/world.js').Player} player @param {number} tick */
export function healthBarFrames(player, tick) {
  const { health, healthBeforeHit, hitTick, npc } = player;
  if (npc || health === undefined) return null;
  const elapsed = hitTick === undefined || tick < hitTick
    ? Infinity
    : (tick - hitTick) * TICK_MS;
  const missingBeyondFirst = Math.max(0, ENCOUNTER_HEALTH - health - 1);
  const displayMs = FIRST_HIT_MS * DISPLAY_GROWTH_PER_HP ** missingBeyondFirst;
  const idleOpacity = health > 0 && health < ENCOUNTER_HEALTH / 3
    ? LOW_HEALTH_OPACITY
    : 0;
  const fade = Math.min(1, Math.max(0, (elapsed - displayMs) / FADE_MS));
  const opacity = 1 - fade * (1 - idleOpacity);
  if (opacity <= 0) return null;
  const current = frameFor(health);
  const previous = frameFor(Math.max(health, healthBeforeHit ?? health));
  return {
    opacity,
    current,
    ghost: Math.min(current, previous + Math.floor(elapsed / FRAME_MS)),
  };
}
