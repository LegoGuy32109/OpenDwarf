// @ts-check

/**
 * Explicit interactions open the trader conversation or pick up dropped items
 * (one stack, or the pickup grid for several). A guest sends each order to the world host, which
 * checks reach and ownership; the world host's own player goes through the same
 * shared rules.
 */

import { highlightedTile } from "../shared/target.js";
import { cancelMining } from "../shared/mining.js";
import {
  canBrowseItemSources,
  hasItemTag,
  pickUp,
  pickupLine,
} from "../shared/items.js";
import { traderAt } from "../shared/shop.js";
import { isPickupGridOpen, openPickupGrid } from "./pickup-grid.js";
import { flash } from "./client-actions.js";
import { droppedHere, heldDisplay, itemSourcesAt } from "./display.js";
import { actionDirection, shopDirection } from "./input-values.js";
import {
  pickupGridStacks,
  pickupSources,
  refreshGridFocus,
} from "./pickup-grid-view.js";

/** @typedef {import('./client-context.js').Context} Context */

/** Pick up the stack of one kind from a tile. The host checks reach and who asked first. @param {Context} ctx @param {{x:number,y:number,z:number}} target @param {string} kind @param {number} count @param {string} [source] */
function pickUpAt(ctx, target, kind, count, source) {
  const { scene } = ctx;
  const entry = source ? undefined : droppedHere(ctx, target);
  const stamp = entry?.stamps
    ?.[entry.stacks.findIndex((stack) => stack.kind === kind)];
  const message = {
    type: "pickup",
    ...target,
    kind,
    count,
    ...(source ? { source } : {}),
    ...(stamp === undefined ? {} : { stamp }),
  };

  if (ctx.isAdmin) {
    ctx.guest?.send(message);
    return true;
  }
  if (ctx.simulation) {
    ctx.simulation.enqueue(
      scene.localId,
      message,
      (result) => {
        if (result.ok) {
          scene.systemLine(String(result.line));
          ctx.sounds.own(["pickup"], target);
        } else flash(ctx, `Cannot pick up: ${result.reason}`);
      },
    );
    return true;
  }
  const result = pickUp(scene.world, scene.localId, target, kind, count, stamp);
  if (result.ok) {
    scene.systemLine(pickupLine(result.kind, result.count));
    ctx.sounds.own(["pickup"], target);
  } else flash(ctx, `Cannot pick up: ${result.reason}`);
}

/** @param {Context} ctx @param {string|null} source */
export function selectPickupSource(ctx, source) {
  const grid = ctx.pickupGrid;
  grid.source = source;
  grid.columns = source === null ? 1 : source ? 4 : 3;
  grid.selected = grid.top = 0;
  grid.tapped = grid.focus = "";
  refreshGridFocus(ctx, pickupGridStacks(ctx));
}

/** Interact with the grid open. @param {Context} ctx */
export function confirmPickupGrid(ctx) {
  const grid = ctx.pickupGrid;
  if (!grid.tile || !canBrowseItemSources(heldDisplay(ctx))) return;
  if (grid.source === null) {
    if (pickupSources(ctx).some(({ id }) => id === grid.focus)) {
      selectPickupSource(ctx, grid.focus);
    }
    return;
  }
  const stack = pickupGridStacks(ctx).find(({ kind }) => kind === grid.focus);
  if (stack) pickUpAt(ctx, grid.tile, stack.kind, stack.count, grid.source);
}

/** Resolve explicit panel, NPC, and pickup interactions on press. Return false for terrain actions.
 * @param {Context} ctx @param {{x:number,y:number}} [aim]
 */
export function interact(ctx, aim) {
  const { scene, bag, shop } = ctx;
  if (bag.isOpen) {
    bag.confirm();
    return true;
  }
  const player = scene.world.players[scene.localId];
  if (!player || scene.chatOpen || scene.menu) return true;
  if (isPickupGridOpen(ctx.pickupGrid)) {
    confirmPickupGrid(ctx);
    return true;
  }
  if (shop.isOpen()) {
    shop.confirm();
    return true;
  }
  if (scene.viewMode !== "entity") {
    flash(ctx, "Switch to entity view to interact");
    return true;
  }
  // Read the aim now: a frame may not have run since the key went down.
  scene.aim = aim ?? actionDirection(ctx);
  const target = highlightedTile(
    player,
    scene.aim,
    scene.viewZ,
    scene.world,
  );
  if (!target) {
    const item = heldDisplay(ctx);
    if (
      hasItemTag(item, "melee") || (scene.viewZ === player.z &&
        (hasItemTag(item, "placeable") || hasItemTag(item, "mineable-tool")))
    ) return false;
    flash(ctx, "Nothing to mine there");
    return true;
  }
  const trader = traderAt(scene.world, target);
  if (trader) {
    shop.open(shopDirection(ctx), { id: trader.id, name: trader.name });
    return true;
  }
  if (!canBrowseItemSources(heldDisplay(ctx))) return false;
  const sources = itemSourcesAt(ctx, target);
  if (sources.length) {
    const [source] = sources;
    if (
      sources.length === 1 && source.type === "ground" &&
      source.stacks?.length === 1
    ) {
      pickUpAt(ctx, target, source.stacks[0].kind, source.stacks[0].count);
      return true;
    }
    openPickupGrid(ctx.pickupGrid, target);
    ctx.pickupGrid.fromList = sources.length > 1;
    selectPickupSource(ctx, sources.length > 1 ? null : source.id);
    ctx.gridKeysAtOpen.clear();
    for (const code of ctx.held) ctx.gridKeysAtOpen.add(code);
    return true;
  }
  return false;
}

/** Stop the local player's mining. The host also cancels it on its own checks. @param {Context} ctx */
export function stopMining(ctx) {
  if (ctx.isAdmin) ctx.guest?.send({ type: "mine-cancel" });
  else if (ctx.simulation) {
    ctx.simulation.enqueue(ctx.scene.localId, { type: "mine-cancel" });
  } else cancelMining(ctx.scene.world, ctx.scene.localId);
}
