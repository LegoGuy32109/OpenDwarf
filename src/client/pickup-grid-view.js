// @ts-check
import { itemSourcesAt } from "./display.js";
import { clampSelection } from "./pickup-grid.js";
/** @typedef {import("./client-context.js").Context} Context */

/** @param {Context} ctx */
export function pickupSources(ctx) {
  return ctx.pickupGrid.tile ? itemSourcesAt(ctx, ctx.pickupGrid.tile) : [];
}

/** @param {Context} ctx */
export function pickupGridStacks(ctx) {
  const grid = ctx.pickupGrid;
  const sources = pickupSources(ctx);
  if (grid.source === null) {
    return sources.map(({ id }) => ({ kind: id, count: 1 }));
  }
  return sources.find(({ id }) => id === grid.source)?.stacks ?? [];
}

/** @param {Context} ctx @param {ReturnType<typeof pickupGridStacks>} stacks */
export function refreshGridFocus(ctx, stacks) {
  const grid = ctx.pickupGrid;
  const index = stacks.findIndex(({ kind }) => kind === grid.focus);
  if (index >= 0) grid.selected = index;
  clampSelection(grid, stacks.length);
  grid.focus = stacks[grid.selected]?.kind ?? "";
}
