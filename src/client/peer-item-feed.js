// @ts-check
import { droppedEntries, droppedItems, inventoryOf } from "../shared/items.js";
import { heldItem } from "../shared/mining.js";
import { hotbarView } from "../shared/hotbar.js";
import { itemSeen } from "../shared/reach.js";

/** Start a fresh item feed for one connection attempt. @param {string} playerId */
export function createPeerItemFeed(playerId) {
  let lastItems = "";
  let lastInventory = "";
  let lastHeld = "";
  let lastHotbar = "";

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
    const entries = droppedItems(world).tiles.size
      ? droppedEntries(world).filter((entry) =>
        master || itemSeen(visible, entry)
      )
      : [];
    const items = JSON.stringify(entries);
    if (items !== lastItems) {
      channel.send(`{"type":"items","entries":${items}}`);
      lastItems = items;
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
