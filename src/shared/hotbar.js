// @ts-check
import { inventoryOf, PICKAXE, STONE_SWORD } from "./items.js";
import { cancelMining, heldItem } from "./mining.js";
import { setHeldItem } from "./held-item.js";

/** @typedef {import('./world.js').Player} Player */
/** @typedef {import('./world.js').World} World */
/** @typedef {{slot:number|null,kind:string,startTick:number,readyTick:number}} Switch */
/** @typedef {{slots:(string|null)[],active:number|null,pending:Switch|null}} Hotbar */

export const SWITCH_TICKS = 10;
export const MAX_HOTBAR_SLOTS = 9;

/** @param {Player} player */
export function startHotbar(player) {
  if (player.hotbar) return;
  inventoryOf(player).push({ kind: STONE_SWORD, count: 1 });
  player.hotbar = {
    slots: [STONE_SWORD, PICKAXE, null],
    active: 1,
    pending: null,
  };
}

/** @param {Player} player @param {string} kind */
function owns(player, kind) {
  return inventoryOf(player).some((stack) =>
    stack.kind === kind && stack.count > 0
  );
}

/** @param {Player} player @returns {Hotbar|undefined} */
export function hotbarView(player) {
  const bar = player.hotbar;
  if (!bar) return;
  const active =
    bar.active !== null && bar.slots[bar.active] === heldItem(player)
      ? bar.active
      : null;
  return { slots: bar.slots, active, pending: bar.pending };
}

/** @param {World} world @param {Player} player @param {number|null} slot @param {string} kind */
function beginSwitch(world, player, slot, kind) {
  const bar = player.hotbar;
  if (!bar || !owns(player, kind)) {
    return { ok: false, reason: "item unavailable" };
  }
  if (bar.pending?.slot === slot && bar.pending.kind === kind) {
    return { ok: true };
  }
  if (!bar.pending && heldItem(player) === kind) {
    bar.active = slot;
    return { ok: true };
  }
  cancelMining(world, player.id);
  bar.pending = {
    slot,
    kind,
    startTick: world.tick,
    readyTick: world.tick + SWITCH_TICKS,
  };
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {number} slot */
export function selectSlot(world, player, slot) {
  const kind = player.hotbar?.slots[slot];
  return kind
    ? beginSwitch(world, player, slot, kind)
    : { ok: false, reason: "slot is empty" };
}

/** @param {World} world @param {Player} player @param {number} slot @param {string} kind */
export function assignSlot(world, player, slot, kind) {
  const bar = player.hotbar;
  if (!bar || slot < 0 || slot >= bar.slots.length || !owns(player, kind)) {
    return { ok: false, reason: "cannot assign slot" };
  }
  bar.slots[slot] = kind;
  if (bar.pending ? bar.pending.slot === slot : bar.active === slot) {
    return beginSwitch(world, player, slot, kind);
  }
  return { ok: true };
}

/** @param {World} world @param {Player} player @param {string} kind */
export function equipFromBag(world, player, kind) {
  const slot = player.hotbar?.slots.indexOf(kind) ?? -1;
  return beginSwitch(world, player, slot < 0 ? null : slot, kind);
}

/** @param {World} world @param {Player} player */
export function finishSwitch(world, player) {
  const bar = player.hotbar;
  const pending = bar?.pending;
  if (!bar || !pending || pending.readyTick > world.tick) return;
  bar.pending = null;
  if (
    (pending.slot === null || bar.slots[pending.slot] === pending.kind) &&
    setHeldItem(world, player.id, pending.kind).ok
  ) bar.active = pending.slot;
}
