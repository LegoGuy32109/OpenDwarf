// @ts-check

import { dropItem, inventoryOf, PICKAXE } from "./items.js";
import { centerTile } from "./locomotion.js";
import { materialInfo, materialSound } from "./materials.js";
import { inReach } from "./reach.js";
import { MINE_HIT_MS, recordSound } from "./sound.js";
import {
  chunkCoord,
  hasChunk,
  OPEN,
  readTile,
  WORLD_TOP,
  writeTile,
} from "./terrain.js";
import { MINING_LEASE_TICKS } from "./single-plane.js";
import { TICK_MS } from "./world.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {{x:number,y:number,z:number}} Tile */
/** @typedef {Player & {held?:string}} Holder */
/**
 * One mining action. It keeps its target until the target leaves reach.
 * @typedef {object} MiningAction
 * @property {string} playerId
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} material what the tile held when mining started
 * @property {string} held the item in hand when mining started
 * @property {number} startTick
 * @property {number} [carriedCredit] progress in tenths of a tick
 * @property {number} durationTicks
 * @property {number} [leaseUntil]
 * @property {number} [hits] mining hit sounds recorded so far
 */
/** @typedef {{ok:true,action:MiningAction}|{ok:false,reason:string}} StartResult */

export { PICKAXE };

/**
 * The item kind an entity holds. A new entity holds its pickaxe, and `setHeldItem`
 * changes it. The empty hand is explicit. If normal use spends the held stack,
 * the player falls back to a pickaxe they still own.
 * @param {Player} player
 */
export function heldItem(player) {
  const kind = /** @type {Holder} */ (player).held;
  if (kind === "") return "";
  const inventory = inventoryOf(player);
  if (kind && inventory.some((stack) => stack.kind === kind)) return kind;
  return inventory.some((stack) => stack.kind === PICKAXE) ? PICKAXE : "";
}

/** Mining time in simulation ticks, or null when the material cannot be mined. @param {number} material */
export function miningTicks(material) {
  const seconds = materialInfo(material)?.miningSeconds;
  return typeof seconds === "number"
    ? Math.max(1, Math.round(seconds * 1000 / TICK_MS))
    : null;
}

/** @type {WeakMap<World,Map<string,MiningAction>>} */
const stores = new WeakMap();

/** @typedef {Tile & {playerId:string,material:number,durationTicks:number,credit:number,nextDecay:number}} PausedMining */
/** @type {WeakMap<World, Map<string, PausedMining>>} */
const pausedStores = new WeakMap();

/** @param {Tile} tile */
const miningKey = ({ x, y, z }) => `${x},${y},${z}`;
const CRACK_DECAY_TICKS = 5_000 / TICK_MS;

/** @param {World} world @param {MiningAction} action */
function miningCredit(world, action) {
  const tick = Math.min(world.tick, action.leaseUntil ?? world.tick);
  return (action.carriedCredit ?? 0) +
    Math.max(0, tick - action.startTick) * DECAL_FRAMES;
}

/** Apply whole stages without losing the fraction within a stage.
 * @param {World} world @param {Map<string, PausedMining>} store @param {string} key
 */
function updatePausedMining(world, store, key) {
  const paused = store.get(key);
  if (!paused) return undefined;
  if (world.tick >= paused.nextDecay) {
    const stages = 1 +
      Math.floor((world.tick - paused.nextDecay) / CRACK_DECAY_TICKS);
    paused.credit -= stages * paused.durationTicks;
    paused.nextDecay += stages * CRACK_DECAY_TICKS;
  }
  const { x, y, z, material } = paused;
  if (
    paused.credit < 0 ||
    (hasChunk(world, chunkCoord(x), chunkCoord(y)) &&
      readTile(world, x, y, z) !== material)
  ) {
    store.delete(key);
    return undefined;
  }
  return paused;
}

/** The host's active mining actions, one per entity. @param {World} world */
export function miningActions(world) {
  let store = stores.get(world);
  if (!store) {
    store = new Map();
    stores.set(world, store);
  }
  return store;
}

/** @typedef {(tile:Tile) => boolean} Sees */

/** Sees every tile: for callers that have no sight set, such as unit tests. @type {Sees} */
const SEES_ALL = () => true;

/**
 * Why `player` may not mine `tile` now, or null when the host would start it:
 * the tile is real, a pickaxe is held, the tile is in reach (path and sight,
 * ADR 0009), and the material can be mined.
 * @param {World} world @param {Player} player @param {Tile} tile @param {Sees} [sees]
 * @returns {string|null}
 */
export function miningRefusal(world, player, tile, sees = SEES_ALL) {
  if (
    !Number.isInteger(tile.x) || !Number.isInteger(tile.y) ||
    !Number.isInteger(tile.z) || tile.z < 0 || tile.z > WORLD_TOP
  ) return "invalid tile";
  if (
    world.planeZ !== undefined &&
    (tile.z !== world.planeZ || player.z !== world.planeZ)
  ) return "not on the play plane";
  if (heldItem(player) !== PICKAXE) return "no pickaxe";
  if (
    tile.z === player.z && tile.x === centerTile(player.x) &&
    tile.y === centerTile(player.y)
  ) return "aim at a neighboring tile";
  if (!inReach(world, player, tile, sees)) return "out of reach";
  if (miningTicks(readTile(world, tile.x, tile.y, tile.z)) === null) {
    return "nothing to mine";
  }
  return null;
}

/**
 * Start mining on the host. The host checks the target, reach, material, and
 * held pickaxe; a guest only names the tile it aimed at. `sees` is the acting
 * entity's current sight. A new target replaces an earlier one. Starting on the
 * tile already being mined changes nothing.
 * @param {World} world @param {string} playerId @param {Tile} tile @param {Sees} [sees] @returns {StartResult}
 */
export function startMining(world, playerId, tile, sees = SEES_ALL) {
  const player = world.players[playerId];
  if (!player) return { ok: false, reason: "unknown player" };
  const reason = miningRefusal(world, player, tile, sees);
  if (reason) return { ok: false, reason };
  const material = readTile(world, tile.x, tile.y, tile.z);
  const durationTicks = miningTicks(material);
  if (durationTicks === null) return { ok: false, reason: "nothing to mine" };
  const store = miningActions(world);
  const current = store.get(playerId);
  if (
    current && current.x === tile.x && current.y === tile.y &&
    current.z === tile.z
  ) return { ok: true, action: current };
  if (current) cancelMining(world, playerId);
  const pausedStore = pausedStores.get(world);
  const paused = pausedStore &&
    updatePausedMining(world, pausedStore, miningKey(tile));
  if (paused) paused.nextDecay = Infinity;
  /** @type {MiningAction} */
  const action = {
    playerId,
    x: tile.x,
    y: tile.y,
    z: tile.z,
    material,
    held: heldItem(player),
    startTick: world.tick,
    ...(paused?.credit ? { carriedCredit: paused.credit } : {}),
    durationTicks,
  };
  store.set(playerId, action);
  return { ok: true, action };
}

/** Cancel an entity's mining. Returns whether there was an action. @param {World} world @param {string} playerId */
export function cancelMining(world, playerId) {
  const actions = miningActions(world);
  const action = actions.get(playerId);
  if (!action) return false;
  actions.delete(playerId);
  const { x, y, z, material, durationTicks } = action;
  if (readTile(world, x, y, z) !== material) return true;
  let store = pausedStores.get(world);
  const key = miningKey(action);
  const previous = store && updatePausedMining(world, store, key);
  const credit = Math.max(
    previous?.credit ?? 0,
    Math.min(miningCredit(world, action), durationTicks * DECAL_FRAMES - 1),
  );
  if (!store) {
    store = new Map();
    pausedStores.set(world, store);
  }
  const stillMining = [...actions.values()].some((other) =>
    miningKey(other) === key
  );
  store.set(key, {
    x,
    y,
    z,
    playerId,
    material,
    durationTicks,
    credit,
    nextDecay: stillMining ? Infinity : world.tick + CRACK_DECAY_TICKS,
  });
  return true;
}

/**
 * Why an action must stop, or null to keep going. Moving does not cancel while
 * the target stays in reach. Leaving reach (path or sight), a changed held
 * item, a missing entity, or a tile that no longer holds the same material
 * does.
 * @param {World} world @param {MiningAction} action @param {Sees} [sees]
 */
export function miningCancelReason(world, action, sees = SEES_ALL) {
  const player = world.players[action.playerId];
  if (!player) return "gone";
  if (action.leaseUntil !== undefined && world.tick >= action.leaseUntil) {
    return "lease expired";
  }
  if (
    world.planeZ !== undefined &&
    (action.z !== world.planeZ || player.z !== world.planeZ)
  ) return "not on the play plane";
  if (!inReach(world, player, action, sees)) return "out of reach";
  if (heldItem(player) !== action.held) return "held item changed";
  if (readTile(world, action.x, action.y, action.z) !== action.material) {
    return "tile changed";
  }
  return null;
}

/**
 * The one place the host handles a finished mining action. The tile becomes
 * air, `writeTile` queues the change for `drainTileChanges`, and one item of
 * the material's item kind drops on the tile, merging with a stack of that
 * kind already there.
 * @param {World} world @param {MiningAction} action
 */
export function completeMining(world, action) {
  pausedStores.get(world)?.delete(miningKey(action));
  writeTile(world, action.x, action.y, action.z, OPEN);
  const tile = { x: action.x, y: action.y, z: action.z };
  const info = materialInfo(action.material);
  recordSound(world, {
    tags: ["mine", "break", materialSound(action.material) ?? "stone"],
    ...tile,
    source: action.playerId,
  });
  const kind = info?.itemKind ?? null;
  if (kind) dropItem(world, tile, kind, 1);
  return { playerId: action.playerId, tile, material: action.material, kind };
}

/**
 * Advance every action by one simulation tick on the host: cancel the ones
 * that lost their target and finish the ones that are done. Returns the
 * finished actions' results. `sightOf` names an entity's current sight, as the
 * host knows it; an entity it names no sight for keeps the path rule alone.
 * @param {World} world @param {(playerId:string) => Sees|undefined} [sightOf]
 */
export function stepMining(world, sightOf) {
  const store = miningActions(world);
  /** @type {ReturnType<typeof completeMining>[]} */
  const finished = [];
  for (const [id, action] of [...store]) {
    if (miningCancelReason(world, action, sightOf?.(id))) {
      cancelMining(world, id);
    } else if (
      miningCredit(world, action) >= action.durationTicks * DECAL_FRAMES
    ) {
      store.delete(id);
      finished.push(completeMining(world, action));
    } else {
      const due = Math.floor(
        (world.tick - action.startTick) * TICK_MS /
          MINE_HIT_MS,
      ) + 1;
      for (; (action.hits ?? 0) < due; action.hits = (action.hits ?? 0) + 1) {
        recordSound(world, {
          tags: ["mine", "hit", materialSound(action.material) ?? "stone"],
          x: action.x,
          y: action.y,
          z: action.z,
          source: action.playerId,
        });
      }
    }
  }
  const paused = pausedStores.get(world);
  if (paused) {
    for (const key of paused.keys()) updatePausedMining(world, paused, key);
  }
  return finished;
}

/** @typedef {{id:string,x:number,y:number,z:number,startTick?:number,paused?:true,elapsedMs:number,totalMs:number}} MiningEntry */

/** Active progress and paused cracks as wire entries. @param {World} world @returns {MiningEntry[]} */
export function miningEntries(world) {
  const entries =
    /** @type {MiningEntry[]} */ ([...miningActions(world).values()].map((
      action,
    ) => ({
      id: action.playerId,
      x: action.x,
      y: action.y,
      z: action.z,
      startTick: action.startTick,
      elapsedMs: miningCredit(world, action) * TICK_MS / DECAL_FRAMES,
      totalMs: action.durationTicks * TICK_MS,
    })));
  for (const paused of pausedStores.get(world)?.values() ?? []) {
    const { x, y, z, playerId, credit, durationTicks } = paused;
    if (!hasChunk(world, chunkCoord(x), chunkCoord(y))) continue;
    entries.push({
      id: playerId,
      x,
      y,
      z,
      paused: true,
      elapsedMs: credit * TICK_MS / DECAL_FRAMES,
      totalMs: durationTicks * TICK_MS,
    });
  }
  return entries;
}

/** Number of breaking decal frames. */
export const DECAL_FRAMES = 10;

/** Decal frame, 0 through 9, for mining progress from 0 to 1. @param {number} progress */
export function decalFrame(progress) {
  return Math.max(
    0,
    Math.min(DECAL_FRAMES - 1, Math.floor(progress * DECAL_FRAMES + 1e-9)),
  );
}

/** Renew a held action without resetting its progress. A changed target stops the old action even when refused.
 * @param {World} world @param {string} playerId @param {Tile} tile @param {Sees} [sees] @returns {StartResult}
 */
export function holdMining(world, playerId, tile, sees = SEES_ALL) {
  const current = miningActions(world).get(playerId);
  if (
    current &&
    (current.x !== tile.x || current.y !== tile.y || current.z !== tile.z ||
      miningCancelReason(world, current, sees))
  ) cancelMining(world, playerId);
  const result = startMining(world, playerId, tile, sees);
  if (result.ok) result.action.leaseUntil = world.tick + MINING_LEASE_TICKS;
  else cancelMining(world, playerId);
  return result;
}
