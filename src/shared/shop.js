// @ts-check

import {
  addStack,
  COIN,
  inPickupReach,
  inventoryOf,
  itemInfo,
  MAX_STACK_COUNT,
  reconcileEquipment,
} from "./items.js";
import { centerTile } from "./locomotion.js";
import { decodeStacks } from "./items-wire.js";

/**
 * The world host settles offers against each trader's stock. Ore has fixed
 * prices and coins are both an item kind and the player's score.
 */

/** @typedef {import('./items.js').Stack} Stack */
/** @typedef {import('./world.js').World} World */

/**
 * Coins paid for one item of each sellable kind. Every other kind (stone, the
 * pickaxe, coins) cannot be sold.
 * @type {Readonly<Record<string,number>>}
 */
export const PRICES = Object.freeze({
  "coal": 1,
  "iron ore": 3,
  "lapis": 4,
  "redstone": 4,
  "gold ore": 8,
  "emerald": 15,
  "diamond": 20,
});

/** @typedef {import('./world.js').Player} Player */
/** @typedef {import('./world.js').Tile} Tile */

/** The tile an entity stands on. @param {Player} entity @returns {Tile} */
function tileOf(entity) {
  return { x: centerTile(entity.x), y: centerTile(entity.y), z: entity.z };
}

/** Whether an NPC entity is a trader, the role that opens the shop (ADR 0010). @param {Player} entity */
export function isTrader(entity) {
  return entity.npc === true && entity.role === "trader";
}

/** The trader NPC standing on `tile`, or undefined. @param {World} world @param {Tile} tile */
export function traderAt(world, tile) {
  return Object.values(world.players).find((entity) => {
    if (!isTrader(entity)) return false;
    const at = tileOf(entity);
    return at.x === tile.x && at.y === tile.y && at.z === tile.z;
  });
}

/** Whether a trader stands on `player`'s tile or a neighboring one on the same level. @param {World} world @param {Player} player */
function nearTrader(world, player) {
  return Object.values(world.players).find((entity) =>
    isTrader(entity) && inPickupReach(player, tileOf(entity))
  );
}

/** Whether the trader NPC `npcId` stands on `player`'s tile or a neighboring one on the same level. @param {World} world @param {Player} player @param {string} npcId */
export function reachesTrader(world, player, npcId) {
  const entity = Object.hasOwn(world.players, npcId)
    ? world.players[npcId]
    : undefined;
  return !!entity && isTrader(entity) && inPickupReach(player, tileOf(entity));
}

/** @param {unknown} kind @returns {number} the unit price, or 0 when the kind cannot be sold */
export function priceOf(kind) {
  return typeof kind === "string" && Object.hasOwn(PRICES, kind)
    ? PRICES[kind]
    : 0;
}

/** @param {unknown} kind */
export function isSellable(kind) {
  return priceOf(kind) > 0;
}

/** The coins in an inventory, which is the score. @param {readonly Stack[]} stacks */
export function coinsIn(stacks) {
  return stacks.find((stack) => stack.kind === COIN)?.count ?? 0;
}

/** @param {number} count */
export function coinsText(count) {
  return `${count} coin${count === 1 ? "" : "s"}`;
}

/**
 * The system line for a sale, such as "Sold coal ×3 for 3 coins".
 * @param {{kind:string,count:number}[]} sold @param {number} coins
 */
export function saleLine(sold, coins) {
  if (sold.length === 1) {
    const [{ kind, count }] = sold;
    return `Sold ${itemInfo(kind)?.name ?? kind} ×${count} for ${
      coinsText(coins)
    }`;
  }
  return `Sold ${sold.reduce((sum, entry) => sum + entry.count, 0)} ore for ${
    coinsText(coins)
  }`;
}

/**
 * @typedef {{ok:true,sold:{kind:string,count:number}[],coins:number,line:string}|{ok:false,reason:string}} SaleResult
 */

/**
 * Sell items from an entity's inventory to the shopkeeper, on the world host.
 * The host checks the entity, its reach to a trader NPC's tile, the kind's
 * price, and that the inventory holds the count. A sale changes nothing unless
 * it passes every check. Coins join the inventory's coin stack.
 * @param {World} world @param {string} playerId @param {unknown} request @param {Player} [trader] @returns {SaleResult}
 */
export function sellItems(world, playerId, request, trader) {
  const player = world.players[playerId];
  if (!player) return { ok: false, reason: "unknown player" };
  trader ??= nearTrader(world, player);
  if (!trader || !reachesTrader(world, player, trader.id)) {
    const anyTrader = Object.values(world.players).some(isTrader);
    return {
      ok: false,
      reason: anyTrader ? "too far from the shopkeeper" : "no shop here",
    };
  }
  const inventory = inventoryOf(player);
  /** @type {{kind:string,count:number}[]} */
  let lots;
  const asked = /** @type {{all?:unknown,kind?:unknown,count?:unknown}} */ (
    request ?? {}
  );
  if (asked.all === true) {
    lots = inventory.filter((stack) => isSellable(stack.kind)).map((
      { kind, count },
    ) => ({ kind, count }));
    if (!lots.length) return { ok: false, reason: "nothing to sell" };
  } else {
    const { kind, count } = asked;
    if (typeof kind !== "string" || !itemInfo(kind)) {
      return { ok: false, reason: "unknown item" };
    }
    if (!isSellable(kind)) {
      return { ok: false, reason: `the shopkeeper does not buy ${kind}` };
    }
    if (!Number.isInteger(count) || /** @type {number} */ (count) < 1) {
      return { ok: false, reason: "invalid count" };
    }
    const have = inventory.find((stack) => stack.kind === kind)?.count ?? 0;
    if (have < /** @type {number} */ (count)) {
      return { ok: false, reason: `you do not have ${count} ${kind}` };
    }
    lots = [{ kind, count: /** @type {number} */ (count) }];
  }
  const expected = lots.reduce(
    (sum, lot) => sum + priceOf(lot.kind) * lot.count,
    0,
  );
  const stock = traderStock(trader);
  if (
    coinsIn(inventory) + Math.min(expected, coinsIn(stock.stacks)) >
      MAX_STACK_COUNT
  ) {
    return { ok: false, reason: "too many coins" };
  }
  const result = settleTrade(world, playerId, {
    npc: trader.id,
    revision: stock.revision,
    give: lots,
    take: [],
  });
  if (!result.ok) return result;
  return {
    ok: true,
    sold: lots,
    coins: result.change,
    line: saleLine(lots, result.change),
  };
}

/** @typedef {{kind:string}|{all:true}} SpokenSale */

/** @typedef {{id:string,revision:number,stacks:Stack[]}} TraderStock */
/** @type {WeakMap<Player,{revision:number,signature:string}>} */
const stockState = new WeakMap();

/** @param {Player} trader @returns {TraderStock} */
export function traderStock(trader) {
  const stacks = inventoryOf(trader);
  let state = stockState.get(trader);
  if (!state) {
    if (!coinsIn(stacks)) addStack(stacks, COIN, 1000);
    stockState.set(
      trader,
      state = { revision: 0, signature: JSON.stringify(stacks) },
    );
  }
  const signature = JSON.stringify(stacks);
  if (signature !== state.signature) {
    state.revision++;
    state.signature = signature;
  }
  return { id: trader.id, revision: state.revision, stacks };
}

/** @param {string} kind */
export function tradePrice(kind) {
  return kind === COIN ? 1 : priceOf(kind);
}

/** @param {readonly Stack[]} stacks */
export function tradeTotal(stacks) {
  return stacks.reduce(
    (sum, stack) => sum + tradePrice(stack.kind) * stack.count,
    0,
  );
}

/** @param {Stack[]} from @param {Stack[]} sent @param {Stack[]} received */
function afterTrade(from, sent, received) {
  const result = from.map((stack) => ({ ...stack }));
  for (const { kind, count } of sent) {
    const index = result.findIndex((stack) => stack.kind === kind);
    if (index < 0 || result[index].count < count) return null;
    result[index].count -= count;
    if (!result[index].count) result.splice(index, 1);
  }
  for (const { kind, count } of received) {
    if (!addStack(result, kind, count)) return null;
  }
  return result;
}

/** @param {World} world @param {string} id @param {Record<string,unknown>} offer @param {()=>boolean} [speak]
 * @returns {{ok:true,line:string,change:number}|{ok:false,reason:string}}
 */
export function settleTrade(world, id, offer, speak = () => true) {
  const player = Object.hasOwn(world.players, id)
    ? world.players[id]
    : undefined;
  if (
    !player || player.npc || player.health === 0 ||
    typeof offer.npc !== "string" ||
    !reachesTrader(world, player, offer.npc)
  ) {
    return { ok: false, reason: "trader out of reach" };
  }
  const trader = world.players[offer.npc];
  if (trader.health === 0) return { ok: false, reason: "trader unavailable" };
  const stock = traderStock(trader);
  if (offer.revision !== stock.revision) {
    return { ok: false, reason: "trader stock changed" };
  }
  const give = decodeStacks(offer.give);
  const take = decodeStacks(offer.take);
  if (
    !give || !take || !give.length ||
    [...give, ...take].some(({ kind }) => !tradePrice(kind))
  ) {
    return { ok: false, reason: "invalid or empty offer" };
  }
  const difference = tradeTotal(give) - tradeTotal(take);
  if (difference < 0) return { ok: false, reason: "offer needs more value" };
  const remainingCoins = coinsIn(stock.stacks) - coinsIn(take);
  if (remainingCoins < 0) return { ok: false, reason: "trader stock changed" };
  const change = Math.min(difference, remainingCoins);
  if (change && !addStack(take, COIN, change)) {
    return { ok: false, reason: "coin stack is full" };
  }
  const bag = inventoryOf(player);
  const playerNext = afterTrade(bag, give, take);
  const traderNext = afterTrade(stock.stacks, take, give);
  if (!playerNext || !traderNext) {
    return { ok: false, reason: "stock or inventory limits prevent the trade" };
  }
  if (!speak()) return { ok: false, reason: "you are talking too much" };
  bag.splice(0, bag.length, ...playerNext);
  stock.stacks.splice(0, stock.stacks.length, ...traderNext);
  const state = stockState.get(trader);
  if (state) {
    state.revision++;
    state.signature = JSON.stringify(stock.stacks);
  }
  reconcileEquipment(player);
  /** @param {Stack[]} stacks */
  const describe = (stacks) =>
    stacks.map(({ kind, count }) =>
      `${count} ${kind === COIN ? (count === 1 ? "coin" : "coins") : kind}`
    ).join(", ") || "nothing";
  return {
    ok: true,
    change,
    line: `Traded ${describe(give)} for ${describe(take)}`,
  };
}
