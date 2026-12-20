// @ts-check

import { inPickupReach } from "../shared/items.js";
import { createStickStepper } from "./stick-step.js";

/** @typedef {{x:number,y:number,z:number}} Tile */
/** @typedef {import('../shared/world.js').Player} Player */

const GRID_SIDE = 3;
/** The first repeat of a held direction waits this long, then repeats at the second rate. */
const REPEAT_DELAY_MS = 350;
const REPEAT_MS = 130;

/**
 * @typedef {object} PickupGrid
 * @property {Tile|null} tile the tile whose stacks the grid shows; null when closed
 * @property {string|null} source null for the source list, empty for loose items
 * @property {boolean} fromList whether Back can return to the source list
 * @property {number} columns
 * @property {string} focus
 * @property {string} tapped
 * @property {number} selected index of the selected stack
 * @property {number} top first visible row of squares
 * @property {string} heldDirection the selection direction currently held, as "dx,dy"
 * @property {boolean} waitForRelease true after opening, until the look control returns to neutral, so the aim that opened the grid does not move the selector
 * @property {number} nextRepeat when a held direction moves the selection again
 * @property {ReturnType<typeof createStickStepper>} stick the gamepad stick's step rule
 */

/** @returns {PickupGrid} */
export function createPickupGrid() {
  return {
    tile: null,
    selected: 0,
    source: "",
    fromList: false,
    columns: GRID_SIDE,
    focus: "",
    tapped: "",
    top: 0,
    heldDirection: "",
    waitForRelease: false,
    nextRepeat: 0,
    stick: createStickStepper(),
  };
}

/** @param {PickupGrid} grid */
export function isPickupGridOpen(grid) {
  return grid.tile !== null;
}

/** @param {PickupGrid} grid @param {Tile} tile */
export function openPickupGrid(grid, tile) {
  grid.tile = { x: tile.x, y: tile.y, z: tile.z };
  grid.selected = 0;
  grid.source = "";
  grid.fromList = false;
  grid.columns = GRID_SIDE;
  grid.focus = grid.tapped = "";
  grid.top = 0;
  grid.heldDirection = "";
  grid.waitForRelease = true;
  grid.stick.releaseFirst();
}

/** @param {PickupGrid} grid */
export function closePickupGrid(grid) {
  grid.tile = null;
}

/** @param {number} count */
function rowCount(count, columns = GRID_SIDE) {
  return Math.ceil(count / columns);
}

/** Move the scroll so the selected row shows. @param {PickupGrid} grid @param {number} count */
function scrollToSelection(grid, count) {
  const row = Math.floor(grid.selected / grid.columns);
  if (row < grid.top) grid.top = row;
  else if (row >= grid.top + GRID_SIDE) grid.top = row - GRID_SIDE + 1;
  grid.top = Math.max(
    0,
    Math.min(grid.top, Math.max(0, rowCount(count, grid.columns) - GRID_SIDE)),
  );
}

/**
 * Keep the selection on a stack that exists, such as after another entity took
 * one. @param {PickupGrid} grid @param {number} count
 */
export function clampSelection(grid, count) {
  grid.selected = Math.max(0, Math.min(grid.selected, count - 1));
  scrollToSelection(grid, count);
}

/**
 * Move the selector by one square. Moving down past the third visible row
 * scrolls by a row, and a square in a missing last-row place moves to the last
 * stack. Returns whether the selection changed.
 * @param {PickupGrid} grid @param {number} count @param {number} dx @param {number} dy
 */
export function moveSelection(grid, count, dx, dy) {
  if (count < 1) return false;
  const before = grid.selected;
  const column = Math.max(
    0,
    Math.min(grid.columns - 1, (grid.selected % grid.columns) + Math.sign(dx)),
  );
  const row = Math.max(
    0,
    Math.min(
      rowCount(count, grid.columns) - 1,
      Math.floor(grid.selected / grid.columns) +
        Math.sign(dy),
    ),
  );
  grid.selected = Math.min(count - 1, row * grid.columns + column);
  scrollToSelection(grid, count);
  return grid.selected !== before;
}

/**
 * Move the selector when a direction starts, then again while it stays held.
 * `direction` is the combined IJKL, look stick, or D-pad direction.
 * @param {PickupGrid} grid @param {number} count @param {{x:number,y:number}} direction @param {number} now
 */
export function stepPickupSelection(grid, count, direction, now) {
  const dx = Math.sign(direction.x);
  const dy = Math.sign(direction.y);
  const held = dx || dy ? `${dx},${dy}` : "";
  if (!held) grid.waitForRelease = false;
  if (grid.waitForRelease) return false;
  if (!held) {
    grid.heldDirection = "";
    return false;
  }
  if (held === grid.heldDirection) {
    if (now < grid.nextRepeat) return false;
    grid.nextRepeat = now + REPEAT_MS;
    return moveSelection(grid, count, dx, dy);
  }
  grid.heldDirection = held;
  grid.nextRepeat = now + REPEAT_DELAY_MS;
  return moveSelection(grid, count, dx, dy);
}

/** @param {PickupGrid} grid @param {number} count @param {number} rows */
export function scrollPickupSelection(grid, count, rows) {
  const top = Math.max(
    0,
    Math.min(grid.top + rows, rowCount(count, grid.columns) - GRID_SIDE),
  );
  if (top === grid.top) return;
  grid.top = top;
  const first = top * grid.columns;
  const last = Math.min(count - 1, first + GRID_SIDE * grid.columns - 1);
  grid.selected = Math.max(first, Math.min(last, grid.selected));
}

/** Select the stack at `index`, such as for a tap. @param {PickupGrid} grid @param {number} count @param {number} index */
export function selectStack(grid, count, index) {
  if (!Number.isInteger(index) || index < 0 || index >= count) return false;
  grid.selected = index;
  scrollToSelection(grid, count);
  return true;
}

/**
 * Why the grid must close, or null when it can stay open. The grid closes when
 * the tile no longer holds a stack, or the entity moves out of reach or to
 * another level.
 * @param {PickupGrid} grid @param {Player|undefined} player @param {number} stackCount
 */
export function closeReason(grid, player, stackCount) {
  if (!grid.tile) return null;
  if (!player) return "no entity";
  if (!inPickupReach(player, grid.tile)) return "out of reach";
  if (stackCount < 1) return "nothing left";
  return null;
}
