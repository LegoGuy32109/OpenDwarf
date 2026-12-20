// @ts-check
import { droppedItems, inventoryOf } from "../shared/items.js";
import { heldItem } from "../shared/mining.js";
import { hotbarView } from "../shared/hotbar.js";
import { canInspect, containers } from "../shared/containers.js";
import { reachesTrader, traderStock } from "../shared/shop.js";
import { itemSeen } from "../shared/reach.js";

/** Start a fresh item feed for one connection attempt. @param {string} playerId */
export function createPeerItemFeed(playerId) {
  let lastItems = "";
  let lastVersion = -1;
  /** @type {import("../shared/items.js").DroppedEntry[]} */
  let lastVisibleDrops = [];
  let lastInventory = "";
  /** @type {string|null} */
  let lastHeld = null;
  let lastHotbar = "";
  let lastSources = "";

  /**
   * Publish visible drops and the recipient's own equipment when they change.
   * @param {import("../shared/world.js").World} world
   * @param {Set<string>} visible
   * @param {boolean} master
   * @param {{send:(data:string)=>void}} channel
   */
  return function publishItems(world, visible, master, channel) {
    const player = world.players[playerId];
    if (!player) return;
    const store = droppedItems(world);
    const entries = [];
    for (const entry of store.tiles.values()) {
      if (master || itemSeen(visible, entry)) entries.push(entry);
    }
    // A stack can change in place, and walking can change which unchanged
    // stacks this peer sees. Either change needs a fresh wire comparison.
    if (
      store.version !== lastVersion ||
      entries.length !== lastVisibleDrops.length ||
      entries.some((entry, index) => entry !== lastVisibleDrops[index])
    ) {
      const items = JSON.stringify(entries);
      if (items !== lastItems) {
        channel.send(`{"type":"items","entries":${items}}`);
        lastItems = items;
      }
      lastVersion = store.version;
      lastVisibleDrops = entries;
    }
    const sources = JSON.stringify({
      type: "item-sources",
      containers: [...containers(world)].filter((entry) =>
        master || itemSeen(visible, entry)
      ).map(({ stacks, ...entry }) => ({
        ...entry,
        ...(canInspect(player, entry) ? { stacks } : {}),
      })),
      traders: player.health === 0 ? [] : Object.values(world.players)
        .filter((npc) =>
          reachesTrader(world, player, npc.id) &&
          (master ||
            itemSeen(visible, {
              ...npc,
              x: Math.round(npc.x),
              y: Math.round(npc.y),
            }))
        )
        .map(traderStock),
    });
    if (sources !== lastSources) {
      channel.send(sources);
      lastSources = sources;
    }
    const stacks = JSON.stringify(inventoryOf(player));
    if (stacks !== lastInventory) {
      channel.send(`{"type":"inventory","stacks":${stacks}}`);
      lastInventory = stacks;
    }
    const held = heldItem(player);
    if (held !== lastHeld) {
      channel.send(JSON.stringify({ type: "held", kind: held }));
      lastHeld = held;
    }
    const hotbar = hotbarView(player);
    if (hotbar) {
      const signature = JSON.stringify(hotbar);
      if (signature !== lastHotbar) {
        channel.send(`{"type":"hotbar","bar":${signature}}`);
        lastHotbar = signature;
      }
    }
  };
}
