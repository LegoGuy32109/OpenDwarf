// @ts-check
// Pixel-art target brackets and independent movement/aim indicators.

import { CURSOR_ICON_DIM } from "../shared/reach.js";
import { facingOf } from "../shared/single-plane.js";
import { interactPreview } from "../shared/interact-preview.js";
import { hasItemTag, itemInfo } from "../shared/items.js";
import { COBBLESTONE } from "../shared/materials.js";
import { heldItem } from "../shared/mining.js";
import { highlightedTile } from "../shared/target.js";
import { readTile } from "../shared/terrain.js";
import { tileVisibility } from "../shared/visibility.js";

/** @typedef {import('./scene-types.js').Scene} Scene */

/** The held icon's share of a tile. */
export const CURSOR_ICON_SIZE = 0.5;

/**
 * What to draw for the cursor: the outline color and opacity, the held item's
 * sheet frame, and the icon's opacity (full when interact would act on the
 * tile, `CURSOR_ICON_DIM` when `preview` is null).
 * @param {string} held the held item kind
 * @param {import('../shared/interact-preview.js').InteractAction} preview
 */
export function cursorParams(held, preview) {
  return {
    color: "#ffffff",
    opacity: 0.25,
    iconFrame: itemInfo(held)?.frame ?? null,
    iconOpacity: preview === null ? CURSOR_ICON_DIM : 1,
  };
}

/**
 * The local cursor for this frame, or null when none shows: the aimed tile
 * (or the tile being mined at rest) with its draw parameters.
 * @param {Pick<Scene,"world"|"localId"|"viewMode"|"pickupTarget"|"aim"|"tileAim"|"tileAimMarker"|"mining"|"viewZ"|"visibility"|"actionGesture"|"heldFeed"|"inventoryFeed"|"items"|"containers">} scene
 */
export function localCursor(scene) {
  const player = scene.world.players[scene.localId];
  if (scene.viewMode !== "entity" || !player) {
    return null;
  }
  if (scene.pickupTarget) {
    return {
      tile: scene.pickupTarget,
      held: "",
      preview: null,
      label: undefined,
      squareOpacity: 0.8,
      ...cursorParams("", null),
    };
  }
  const aiming = scene.actionGesture?.aiming;
  const aim = aiming
    ? scene.actionGesture
    : scene.aim.x || scene.aim.y
    ? scene.aim
    : facingOf(player);
  const mining = (scene.mining ?? []).find((entry) =>
    !entry.paused && entry.id === scene.localId && entry.z === scene.viewZ
  );
  const tile = scene.tileAim ?? mining ??
    highlightedTile(player, aim ?? facingOf(player), scene.viewZ, scene.world);
  if (!tile) return null;
  const at = { x: tile.x, y: tile.y, z: tile.z };
  const held = scene.heldFeed ?? heldItem(player);
  // Guest snapshots omit private equipment. Preview against the same reliable
  // feeds that supply the action button, without mutating the shared player.
  const actor = scene.heldFeed === undefined ? player : {
    ...player,
    held,
    inventory: scene.inventoryFeed ?? [],
  };
  const preview = interactPreview(
    scene.world,
    actor,
    at,
    (t) => tileVisibility(scene.visibility, t.x, t.y, t.z) === "visible",
  );
  const pickaxe = hasItemTag(held, "mineable-tool");
  const miningHere = mining?.x === at.x && mining.y === at.y &&
    mining.z === at.z;
  const itemTarget = scene.tileAimMarker &&
    [scene.items, scene.containers].some((entries) =>
      entries?.some((entry) =>
        entry.x === at.x && entry.y === at.y && entry.z === at.z
      )
    );
  const square = itemTarget ||
    scene.tileAim && (pickaxe ? !miningHere : scene.tileAimMarker);
  const squareOpacity = square
    ? (pickaxe || itemTarget || preview === "place" ? 0.8 : 0.35)
    : 0;
  const label = scene.tileAim && !pickaxe &&
      readTile(scene.world, at.x, at.y, at.z) === COBBLESTONE &&
      tileVisibility(scene.visibility, at.x, at.y, at.z) === "visible"
    ? "Cobblestone"
    : undefined;
  return {
    tile: at,
    held,
    preview,
    label,
    squareOpacity,
    ...cursorParams(held, preview),
  };
}

/** The local aim marker exists only during an eligible directional action gesture.
 * @param {Pick<Scene,"localId"|"actionGesture">} scene
 * @param {import('../shared/world.js').Player} player
 */
export function directionMarkers(scene, player) {
  if (player.id !== scene.localId || !scene.actionGesture?.aiming) return [];
  const { x, y } = scene.actionGesture;
  return x || y ? [{ x, y, aiming: true }] : [];
}
