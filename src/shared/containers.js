// @ts-check
import {
  inPickupReach,
  inventoryOf,
  playerTile,
  reconcileEquipment,
  takeIntoBag,
} from "./items.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world.js').Player} Player */
/** @typedef {import('./items.js').Stack} Stack */
/** @typedef {import('./items.js').Tile & {id:string,title:string,type:"corpse"|"chest",facingLeft:boolean,stacks?:Stack[]}} Container */
/** @type {WeakMap<World,{serial:number,entries:Map<string,Container & {stacks:Stack[]}>}>} */
const stores = new WeakMap();

/** @param {World} world */
function store(world) {
  let value = stores.get(world);
  if (!value) stores.set(world, value = { serial: 0, entries: new Map() });
  return value;
}

/** @param {World} world */
export function containers(world) {
  return store(world).entries.values();
}

/** @param {World} world @param {Omit<Container,"id"|"type">} chest */
export function addChest(world, chest) {
  const { entries } = store(world);
  const id = `chest-${++store(world).serial}`;
  entries.set(id, {
    ...chest,
    id,
    type: "chest",
    stacks: chest.stacks?.map((stack) => ({ ...stack })) ?? [],
  });
  return id;
}

/** @param {World} world @param {Player} player */
export function leaveCorpse(world, player) {
  const stacks = inventoryOf(player).splice(0);
  reconcileEquipment(player);
  if (!stacks.length) return;
  const id = `corpse-${++store(world).serial}`;
  store(world).entries.set(id, {
    ...playerTile(player),
    id,
    type: "corpse",
    stacks,
    title: player.name ? `${player.name}'s corpse` : "Dwarf corpse",
    facingLeft: player.facingLeft,
  });
}

/** @param {Player} player @param {Container} source */
export function canInspect(player, source) {
  return !player.npc && player.health !== 0 && inPickupReach(player, source);
}

/** @param {World} world @param {Player} buyer @param {string} id @param {import("./items.js").Tile} tile @param {unknown} kind @param {unknown} [count] @returns {import("./items.js").PickupResult} */
export function takeFromContainer(world, buyer, id, tile, kind, count) {
  const { entries } = store(world);
  const source = entries.get(id);
  if (
    !source || source.x !== tile.x || source.y !== tile.y ||
    source.z !== tile.z ||
    !canInspect(buyer, source)
  ) {
    return { ok: false, reason: "container unavailable" };
  }
  const result = takeIntoBag(buyer, source.stacks, kind, count);
  if (result.ok && source.type === "corpse" && !source.stacks.length) {
    entries.delete(id);
  }
  return result;
}
