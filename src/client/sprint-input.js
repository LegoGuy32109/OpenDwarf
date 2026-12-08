// @ts-check
import { openLevel } from "./input-values.js";

/** @typedef {import('./client-context.js').Context} Context */
const TAP_MS = 240;
const DOUBLE_TAP_MS = 320;

export function createSprintInput() {
  return {
    latched: false,
    held: /** @type {Map<string,number>} */ (new Map()),
    lastTap: /** @type {{source:string,at:number}|null} */ (null),
  };
}

/** @param {Context} ctx @param {string} source @param {number} now */
export function pressSprint(ctx, source, now) {
  if (!ctx.stamina.locked && openLevel(ctx) === null && !ctx.scene.chatOpen) {
    ctx.sprintInput.held.set(source, now);
  }
}

/** @param {Context} ctx @param {string} source @param {number} now @param {boolean} [cancelled] */
export function releaseSprint(ctx, source, now, cancelled = false) {
  const input = ctx.sprintInput;
  const start = input.held.get(source);
  if (!input.held.delete(source)) return;
  if (
    cancelled || ctx.stamina.locked || ctx.scene.chatOpen ||
    openLevel(ctx) !== null || start === undefined || now - start > TAP_MS
  ) {
    input.lastTap = null;
  } else if (
    input.lastTap?.source === source && now - input.lastTap.at <= DOUBLE_TAP_MS
  ) {
    input.latched = !input.latched;
    input.lastTap = null;
  } else {
    input.lastTap = { source, at: now };
  }
}

/** @param {Context} ctx */
export function toggleSprintLatch(ctx) {
  if (!ctx.stamina.locked) ctx.sprintInput.latched = !ctx.sprintInput.latched;
}

/** @param {Context} ctx */
export function sprintRequested(ctx) {
  return !ctx.scene.chatOpen && openLevel(ctx) === null &&
    (ctx.sprintInput.latched || ctx.sprintInput.held.size > 0);
}

/** @param {Context} ctx @param {boolean} [keepLatch] */
export function clearSprintInput(ctx, keepLatch = false) {
  ctx.sprintInput.held.clear();
  ctx.sprintInput.lastTap = null;
  if (!keepLatch) ctx.sprintInput.latched = false;
}
