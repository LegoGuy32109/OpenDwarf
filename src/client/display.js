// @ts-check

/**
 * What the client draws from the world each frame: the dropped items, the local
 * inventory, the held item, the mining actions, and the stacks on a tile. A
 * world host reads them from its own world; a guest reads what the world host
 * sent (the `scene` feeds). It changes nothing.
 */

import { TICK_MS } from "../shared/world.js";
import { tileVisibility } from "../shared/visibility.js";
import { heldItem, miningEntries, PICKAXE } from "../shared/mining.js";
import { droppedAt, droppedItems, inventoryOf } from "../shared/items.js";
import { itemSeen } from "../shared/reach.js";
import { clamp } from "./ui-kit.js";
import { hotbarView, SWITCH_TICKS } from "../shared/hotbar.js";

/** @typedef {import('./client-context.js').Context} Context */

/** The stacks of dropped items on a tile, as this client knows them. @param {Context} ctx @param {{x:number,y:number,z:number}} tile */
export function droppedHere(ctx, tile) {
  const { scene } = ctx;
  if (!ctx.isAdmin) return droppedAt(scene.world, tile);
  return scene.itemFeed?.find((entry) =>
    entry.x === tile.x && entry.y === tile.y && entry.z === tile.z
  )?.stacks ?? [];
}

/** The dropped items to draw this frame: tiles in sight (or the floor under them), or all in master view. @param {Context} ctx */
export function itemsDisplay(ctx) {
  const { scene } = ctx;
  if (ctx.isAdmin) return scene.itemFeed ?? [];
  const store = droppedItems(scene.world).tiles;
  if (!store.size) return [];
  return [...store.values()].filter((entry) =>
    scene.viewMode === "master" ||
    itemSeen(scene.visibility.visible, entry)
  );
}

/** The local player's inventory. @param {Context} ctx */
export function inventoryDisplay(ctx) {
  const { scene } = ctx;
  if (ctx.isAdmin) return scene.inventoryFeed ?? [];
  const player = scene.world.players[scene.localId];
  return player ? inventoryOf(player) : [];
}

/** The item kind the local player holds. @param {Context} ctx */
export function heldDisplay(ctx) {
  const { scene } = ctx;
  if (ctx.isAdmin) return scene.heldFeed ?? PICKAXE;
  const player = scene.world.players[scene.localId];
  return player ? heldItem(player) : PICKAXE;
}

/** @param {Context} ctx */
export function hotbarDisplay(ctx) {
  const { scene } = ctx;
  if (ctx.isAdmin) return scene.hotbarFeed;
  const player = scene.world.players[scene.localId];
  return player ? hotbarView(player) : undefined;
}

/** @type {WeakMap<Context,{id:string,until:number,switch:import('../shared/hotbar.js').Switch}>} */
const optimisticHotbar = new WeakMap();

/** @param {Context} ctx @param {number} slot @param {string} kind */
export function previewHotbar(ctx, slot, kind) {
  if (
    optimisticHotbar.get(ctx)?.switch.slot === slot &&
    displayedSwitch(ctx)?.slot === slot
  ) return;
  const startTick = ctx.scene.world.tick;
  optimisticHotbar.set(ctx, {
    id: ctx.scene.localId,
    until: performance.now() + 400,
    switch: { slot, kind, startTick, readyTick: startTick + SWITCH_TICKS },
  });
}

/** @param {Context} ctx @param {ReturnType<typeof hotbarDisplay>} [bar] */
export function displayedSwitch(ctx, bar = hotbarDisplay(ctx)) {
  const preview = optimisticHotbar.get(ctx);
  if (!preview) return bar?.pending;
  if (
    !bar || preview.id !== ctx.scene.localId ||
    performance.now() >= preview.until ||
    bar.pending?.slot === preview.switch.slot ||
    (!bar.pending && bar.active === preview.switch.slot)
  ) {
    optimisticHotbar.delete(ctx);
    return bar?.pending;
  }
  return preview.switch;
}

/** The mining actions to draw this frame, with progress from 0 to 1. @param {Context} ctx @param {number} alpha */
export function miningDisplay(ctx, alpha) {
  const { scene } = ctx;
  if (ctx.isAdmin) {
    const feed = scene.mineFeed;
    if (!feed) return [];
    const now = performance.now();
    return feed.entries.map((entry) => ({
      id: entry.id,
      x: entry.x,
      y: entry.y,
      z: entry.z,
      startTick: entry.startTick,
      paused: entry.paused,
      progress: clamp(
        (entry.elapsedMs + (entry.paused ? 0 : now - feed.at)) / entry.totalMs,
        0,
        1,
      ),
    }));
  }
  return miningEntries(scene.world).filter((entry) =>
    (!entry.paused && entry.id === scene.localId) ||
    scene.viewMode === "master" ||
    tileVisibility(scene.visibility, entry.x, entry.y, entry.z) === "visible"
  ).map((entry) => ({
    id: entry.id,
    x: entry.x,
    y: entry.y,
    z: entry.z,
    startTick: entry.startTick,
    paused: entry.paused,
    progress: clamp(
      (entry.elapsedMs + (entry.paused ? 0 : alpha * TICK_MS)) / entry.totalMs,
      0,
      1,
    ),
  }));
}
