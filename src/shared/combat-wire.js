// @ts-check
import { MAX_HOTBAR_SLOTS } from "./hotbar.js";
import { isItemKind } from "./items.js";
import { MELEE_WEAPONS } from "./melee.js";
import { counter, identifier, record } from "./wire-parse.js";

/** @param {unknown} value @returns {import('./hotbar.js').Hotbar|undefined} */
export function decodeHotbar(value) {
  if (
    !record(value) || !Array.isArray(value.slots) ||
    value.slots.length < 1 || value.slots.length > MAX_HOTBAR_SLOTS ||
    !value.slots.every((kind) => kind === null || isItemKind(kind))
  ) return;
  const count = value.slots.length;
  const slot = (/** @type {unknown} */ index) =>
    index === null || counter(index, count - 1);
  if (!slot(value.active)) return;
  const pending = value.pending;
  if (
    pending !== null && (!record(pending) || !slot(pending.slot) ||
      !isItemKind(pending.kind) || !counter(pending.startTick) ||
      !counter(pending.readyTick) || pending.readyTick <= pending.startTick)
  ) return;
  return /** @type {import('./hotbar.js').Hotbar} */ ({
    slots: value.slots,
    active: value.active,
    pending,
  });
}

/** @param {unknown} value @returns {import('./melee.js').Swing[]|undefined} */
export function decodeSwings(value) {
  if (
    !Array.isArray(value) || value.length > 1024 ||
    !value.every((entry) =>
      record(entry) && identifier(entry.id) &&
      counter(entry.startTick) && counter(entry.octant, 7) &&
      (entry.timed === undefined || typeof entry.timed === "boolean") &&
      typeof entry.kind === "string" && Object.hasOwn(MELEE_WEAPONS, entry.kind)
    )
  ) return;
  return value;
}
