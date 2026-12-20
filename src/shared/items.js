// @ts-check

import { centerTile, PLAYER_SIZE } from "./locomotion.js";
import { recordSound } from "./sound.js";
import { WORLD_TOP } from "./terrain.js";

/**
 * A bag, a ground tile, and a container each keep a separate stack list.
 * The host merges matching kinds and checks the stack cap before a transfer.
 */

/**
 * @typedef {object} Stack
 * @property {string} kind an item kind from `ITEM_KINDS`
 * @property {number} count how many items, from 1 to `MAX_STACK_COUNT`
 */
/** @typedef {{x:number,y:number,z:number}} Tile */
/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {Tile & {stacks:Stack[],stamps?:number[]}} DroppedEntry the stacks that lie on one tile */

export const STONE_ITEM = "stone";
export const COIN = "coin";
/** Width of a dropped item square, in tiles. */
export const DROP_SIZE = 0.625;
/** The item kind that lets an entity mine while it is held. */
export const PICKAXE = "pickaxe";
export const STONE_SWORD = "stone sword";

/** Manual pickup uses an empty hand or the pickaxe. @param {string} kind */
export function canBrowseItemSources(kind) {
  return kind === "" || kind === PICKAXE;
}

/**
 * Every item kind with its row in the item sprite sheet `public/assets/items.png`.
 * The sheet is one column of 16×16 frames; `frame` counts down from the top
 * and `ITEM_FRAMES` is the frame count. `scripts/make-item-sheet.ts` draws it.
 * Add new kinds at the end, because the frames and the wire use them.
 * @typedef {{kind:string,name:string,frame:number,tags:readonly string[]}} ItemInfo
 * @type {readonly ItemInfo[]}
 */
export const ITEM_KINDS = Object.freeze([
  {
    kind: STONE_ITEM,
    name: "stone",
    frame: 0,
    tags: ["placeable"],
  },
  { kind: "coal", name: "coal", frame: 1, tags: [] },
  { kind: "iron ore", name: "iron ore", frame: 2, tags: [] },
  { kind: "gold ore", name: "gold ore", frame: 3, tags: [] },
  { kind: "lapis", name: "lapis", frame: 4, tags: [] },
  { kind: "redstone", name: "redstone", frame: 5, tags: [] },
  { kind: "diamond", name: "diamond", frame: 6, tags: [] },
  { kind: "emerald", name: "emerald", frame: 7, tags: [] },
  { kind: COIN, name: "coin", frame: 8, tags: ["throwable"] },
  { kind: PICKAXE, name: "pickaxe", frame: 9, tags: ["mineable-tool"] },
  { kind: STONE_SWORD, name: "stone sword", frame: 10, tags: ["melee"] },
]);

/** Number of 16×16 frames in the item sprite sheet. */
export const ITEM_FRAMES = ITEM_KINDS.length;

/** The most items one stack holds. */
export const MAX_STACK_COUNT = 9999;

/** Milliseconds each kind shows while several kinds share a tile. */
export const ICON_CYCLE_MS = 1000;

/** @param {unknown} kind @returns {ItemInfo|null} */
export function itemInfo(kind) {
  return ITEM_KINDS.find((info) => info.kind === kind) ?? null;
}

/** @param {unknown} kind */
export function isItemKind(kind) {
  return itemInfo(kind) !== null;
}

/**
 * Add `count` items to a stack list, merging with the stack of the same kind.
 * Returns false and changes nothing for an unknown kind, a count that is not a
 * positive whole number, or a stack that would pass `MAX_STACK_COUNT`.
 * @param {Stack[]} stacks @param {string} kind @param {number} [count]
 */
export function addStack(stacks, kind, count = 1) {
  if (!isItemKind(kind) || !Number.isInteger(count) || count < 1) return false;
  const stack = stacks.find((entry) => entry.kind === kind);
  if (stack) {
    if (stack.count + count > MAX_STACK_COUNT) return false;
    stack.count += count;
  } else if (count > MAX_STACK_COUNT) return false;
  else stacks.push({ kind, count });
  return true;
}

/**
 * Remove a whole stack from a list and return it, or null when the index holds
 * none.
 * @param {Stack[]} stacks @param {number} index
 */
export function takeStack(stacks, index) {
  if (!Number.isInteger(index) || index < 0 || index >= stacks.length) {
    return null;
  }
  return stacks.splice(index, 1)[0];
}

/** @param {Stack[]} stacks @returns {Stack[]} */
function copyStacks(stacks) {
  return stacks.map(({ kind, count }) => ({ kind, count }));
}

/**
 * The index of the stack of one kind in a list, or -1. A pickup names the kind
 * rather than a position, because another entity's pickup can shift the list
 * between the pickup grid's choice and the world host's check.
 * @param {Stack[]} stacks @param {unknown} kind
 */
function stackIndexOfKind(stacks, kind) {
  return stacks.findIndex((stack) => stack.kind === kind);
}

/**
 * The index into a tile's stacks that its icon shows at `nowMs`. Kinds take
 * turns, `ICON_CYCLE_MS` each; one kind always shows.
 * @param {number} stackCount @param {number} nowMs
 */
export function cycleIndex(stackCount, nowMs) {
  if (stackCount <= 1) return 0;
  return Math.floor(nowMs / ICON_CYCLE_MS) % stackCount;
}

/** @typedef {Player & {inventory?:Stack[]}} Carrier */

/**
 * The live inventory of an entity.
 * @param {Player} player @returns {Stack[]}
 */
export function inventoryOf(player) {
  const carrier = /** @type {Carrier} */ (player);
  carrier.inventory ??= [];
  return carrier.inventory;
}

/** @param {Player} player */
export function grantStarterLoadout(player) {
  const bag = inventoryOf(player);
  bag.splice(0, bag.length, { kind: PICKAXE, count: 1 }, {
    kind: STONE_SWORD,
    count: 1,
  });
  player.held = PICKAXE;
}

/** Clear equipment references to items the player no longer owns. @param {Player} player */
export function reconcileEquipment(player) {
  const bag = inventoryOf(player);
  /** @param {string|null|undefined} kind */
  const owns = (kind) => bag.some((stack) => stack.kind === kind);
  if (!owns(player.held)) player.held = "";
  const bar = player.hotbar;
  if (!bar) return;
  for (const [index, kind] of bar.slots.entries()) {
    if (owns(kind)) continue;
    bar.slots[index] = null;
    if (bar.active === index) bar.active = null;
  }
  if (bar.pending && !owns(bar.pending.kind)) bar.pending = null;
}

/** @type {WeakMap<Player, Map<string, Set<string>>>} */
const suppressedDrops = new WeakMap();

/** @param {Player} player */
export function playerTile(player) {
  return { x: centerTile(player.x), y: centerTile(player.y), z: player.z };
}

/** @param {World} world @param {Player} player @param {unknown} kind */
export function dropFromBag(world, player, kind) {
  const bag = inventoryOf(player);
  const index = stackIndexOfKind(bag, kind);
  if (index < 0) return { ok: false, reason: "item unavailable" };
  const stack = bag[index];
  const tile = playerTile(player);
  if (!dropItem(world, tile, stack.kind)) {
    return { ok: false, reason: "ground stack is full" };
  }
  if (--stack.count === 0) bag.splice(index, 1);
  reconcileEquipment(player);
  let suppression = suppressedDrops.get(player);
  if (!suppression) suppressedDrops.set(player, suppression = new Map());
  const key = tileKey(tile);
  let kinds = suppression.get(key);
  if (!kinds) suppression.set(key, kinds = new Set());
  kinds.add(stack.kind);
  return { ok: true };
}

/** @param {Tile} tile */
function tileKey(tile) {
  return `${tile.x},${tile.y},${tile.z}`;
}

/**
 * @typedef {object} DroppedStore
 * @property {Map<string,DroppedEntry & {stamps:number[]}>} tiles
 * @property {number} version raised on every change, so a sender can skip unchanged lists
 */

/** @type {WeakMap<World,DroppedStore>} */
const stores = new WeakMap();

/** The host's dropped items, by tile. Items stay until picked up or the session ends. @param {World} world */
export function droppedItems(world) {
  let store = stores.get(world);
  if (!store) {
    store = { tiles: new Map(), version: 0 };
    stores.set(world, store);
  }
  return store;
}

/** The stacks on a tile, or an empty list. The list is the live one: copy it before keeping it. @param {World} world @param {Tile} tile @returns {Stack[]} */
export function droppedAt(world, tile) {
  return droppedEntry(world, tile)?.stacks ?? [];
}

/** @param {World} world @param {Tile} tile */
export function droppedEntry(world, tile) {
  return droppedItems(world).tiles.get(tileKey(tile));
}

/**
 * Drop items on a tile. Items of one kind on a tile merge into one stack.
 * @param {World} world @param {Tile} tile @param {string} kind @param {number} [count]
 */
export function dropItem(world, tile, kind, count = 1) {
  const store = droppedItems(world);
  const key = tileKey(tile);
  const entry = store.tiles.get(key) ??
    { x: tile.x, y: tile.y, z: tile.z, stacks: [], stamps: [] };
  if (!addStack(entry.stacks, kind, count)) return false;
  store.tiles.set(key, entry);
  entry.stamps[stackIndexOfKind(entry.stacks, kind)] = ++store.version;
  return true;
}

/**
 * Reach rule for a pickup: the tile lies on the entity's level, and is its own
 * tile or one of the eight around it.
 * @param {Player} player @param {Tile} tile
 */
export function inPickupReach(player, tile) {
  return tile.z === player.z &&
    Math.abs(tile.x - centerTile(player.x)) <= 1 &&
    Math.abs(tile.y - centerTile(player.y)) <= 1;
}

/** @typedef {{ok:true,kind:string,count:number}|{ok:false,reason:string}} PickupResult */

/**
 * Pick up a whole stack from a tile into an entity's inventory, on the world
 * host. The host checks the entity, the tile, and reach; a guest only names the
 * tile it aimed at and the kind of the stack it chose in the pickup grid. The
 * host handles requests one at a time, so when two entities ask for one stack,
 * the first request gets it and the second one is refused with "nothing to
 * pick up".
 * @param {World} world @param {string} playerId @param {Tile} tile @param {unknown} kind @param {unknown} [count] @param {unknown} [stamp] @returns {PickupResult}
 */
export function pickUp(world, playerId, tile, kind, count, stamp) {
  const player = world.players[playerId];
  if (!player) return { ok: false, reason: "unknown player" };
  if (
    !Number.isInteger(tile.x) || !Number.isInteger(tile.y) ||
    !Number.isInteger(tile.z) || tile.z < 0 || tile.z > WORLD_TOP
  ) return { ok: false, reason: "invalid tile" };
  if (!isItemKind(kind)) return { ok: false, reason: "unknown item" };
  if (!inPickupReach(player, tile)) {
    return {
      ok: false,
      reason: tile.z !== player.z ? "not on your level" : "out of reach",
    };
  }
  const store = droppedItems(world);
  const key = tileKey(tile);
  const entry = store.tiles.get(key);
  const index = entry ? stackIndexOfKind(entry.stacks, kind) : -1;
  if (!entry || index < 0) return { ok: false, reason: "nothing to pick up" };
  if (stamp !== undefined && stamp !== entry.stamps[index]) {
    return { ok: false, reason: "stack changed" };
  }
  const result = takeIntoBag(player, entry.stacks, kind, count);
  if (!result.ok) return result;
  entry.stamps.splice(index, 1);
  for (const actor of Object.values(world.players)) {
    suppressedDrops.get(actor)?.get(key)?.delete(result.kind);
  }
  if (!entry.stacks.length) store.tiles.delete(key);
  store.version++;
  recordSound(world, {
    tags: ["pickup"],
    x: tile.x,
    y: tile.y,
    z: tile.z,
    source: playerId,
  });
  return result;
}

/** @param {Player} player @param {Stack[]} stacks @param {unknown} kind @param {unknown} [count] @returns {PickupResult} */
export function takeIntoBag(player, stacks, kind, count) {
  const index = stackIndexOfKind(stacks, kind);
  if (index < 0) return { ok: false, reason: "nothing to pick up" };
  const stack = stacks[index];
  if (count !== undefined && stack.count !== count) {
    return { ok: false, reason: "stack changed" };
  }
  if (!addStack(inventoryOf(player), stack.kind, stack.count)) {
    return { ok: false, reason: "inventory is full" };
  }
  stacks.splice(index, 1);
  return { ok: true, kind: stack.kind, count: stack.count };
}

/** @typedef {(id:string,tile:Tile,kind:string,count:number)=>void} AutoPickup */

/** Collect all stacks whose drop square intersects the player's footprint.
 * @param {World} world @param {Player} player @param {AutoPickup} [notify]
 */
export function collectOverlappingDrops(world, player, notify) {
  const { tiles } = droppedItems(world);
  const suppression = suppressedDrops.get(player);
  const { x, y, z } = player;
  const reach = ((player.size ?? PLAYER_SIZE) + DROP_SIZE) / 2;
  if (suppression) {
    for (const key of suppression.keys()) {
      const entry = tiles.get(key);
      if (
        !entry || entry.z !== z || Math.abs(x - entry.x) >= reach ||
        Math.abs(y - entry.y) >= reach
      ) suppression.delete(key);
    }
  }
  for (let ty = Math.floor(y - reach) + 1; ty < y + reach; ty++) {
    for (let tx = Math.floor(x - reach) + 1; tx < x + reach; tx++) {
      const tile = { x: tx, y: ty, z };
      const entry = tiles.get(tileKey(tile));
      if (!entry) continue;
      for (const { kind } of [...entry.stacks]) {
        if (suppression?.get(tileKey(tile))?.has(kind)) continue;
        const result = pickUp(world, player.id, tile, kind);
        if (result.ok) notify?.(player.id, tile, kind, result.count);
      }
    }
  }
}

/** The system line for a pickup, such as "Picked up coal ×1". @param {string} kind @param {number} count */
export function pickupLine(kind, count) {
  return `Picked up ${itemInfo(kind)?.name ?? kind} ×${count}`;
}

/** Every tile's stacks as wire entries. The lists are copies. @param {World} world @returns {DroppedEntry[]} */
export function droppedEntries(world) {
  return [...droppedItems(world).tiles.values()].map((entry) => ({
    x: entry.x,
    y: entry.y,
    z: entry.z,
    stacks: copyStacks(entry.stacks),
    stamps: [...entry.stamps],
  }));
}

/** Item capabilities shared by host validation and input. @param {unknown} kind @param {string} tag */
export function hasItemTag(kind, tag) {
  return itemInfo(kind)?.tags?.includes(tag) ?? false;
}
