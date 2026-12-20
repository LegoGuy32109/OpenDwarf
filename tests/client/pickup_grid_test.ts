import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import {
  clampSelection,
  closePickupGrid,
  closeReason,
  createPickupGrid,
  moveSelection,
  openPickupGrid,
  selectStack,
  stepPickupSelection,
} from "../../src/client/pickup-grid.js";
import { addPlayer } from "../../src/shared/world.js";
import { createFixtureWorld } from "../../src/shared/world-builder.js";

const tile = { x: 6, y: 5, z: 1 };
function opened() {
  const grid = createPickupGrid();
  openPickupGrid(grid, tile);
  grid.waitForRelease = false;
  return { grid };
}

test("the selector moves in the 3×3 squares and stops at the edges", () => {
  const { grid } = opened();
  assertEquals(moveSelection(grid, 5, 1, 0), true);
  assertEquals(grid.selected, 1);
  assertEquals(moveSelection(grid, 5, 0, 1), true);
  assertEquals(grid.selected, 4);
  // Row 1 holds two stacks, so moving right from the last one stops there.
  assertEquals(moveSelection(grid, 5, 1, 0), false);
  assertEquals(moveSelection(grid, 5, 0, 1), false);
  assertEquals(moveSelection(grid, 5, -1, -1), true);
  assertEquals(grid.selected, 0);
  assertEquals(moveSelection(grid, 5, -1, -1), false);
});

test("moving down into a short last row lands on the last stack", () => {
  const { grid } = opened();
  grid.selected = 2;
  moveSelection(grid, 5, 0, 1);
  assertEquals(grid.selected, 4);
});

test("more than nine stacks scroll one row", () => {
  const { grid } = opened();
  for (let i = 0; i < 3; i++) moveSelection(grid, 10, 0, 1);
  assertEquals(grid.selected, 9);
  assertEquals(grid.top, 1);
  moveSelection(grid, 10, 0, -1);
  moveSelection(grid, 10, 0, -1);
  assertEquals(grid.top, 1);
  moveSelection(grid, 10, 0, -1);
  assertEquals(grid.top, 0);
});

test("a tap selects only a valid slot", () => {
  const { grid } = opened();
  assert(selectStack(grid, 4, 3));
  assertEquals(grid.selected, 3);
  assert(!selectStack(grid, 4, 4));
  assert(!selectStack(grid, 4, -1));
});

test("the aim held while opening does not move the selector", () => {
  const { grid } = opened();
  grid.waitForRelease = true;
  const down = { x: 0, y: 1 };
  assert(!stepPickupSelection(grid, 5, down, 10), "still held from opening");
  assert(!stepPickupSelection(grid, 5, down, 1000), "no repeat either");
  assertEquals(grid.selected, 0);
  assert(!stepPickupSelection(grid, 5, { x: 0, y: 0 }, 1100), "released");
  assert(stepPickupSelection(grid, 5, down, 1200), "a new press moves it");
  assertEquals(grid.selected, 3);
});

test("a held direction moves once, then repeats after a delay", () => {
  const { grid } = opened();
  const down = { x: 0, y: 1 };
  assert(stepPickupSelection(grid, 10, down, 1000));
  assertEquals(grid.selected, 3);
  assert(
    !stepPickupSelection(grid, 10, down, 1100),
    "no move before the delay",
  );
  assert(stepPickupSelection(grid, 10, down, 1400), "first repeat");
  assertEquals(grid.selected, 6);
  assert(!stepPickupSelection(grid, 10, down, 1450));
  assert(!stepPickupSelection(grid, 10, { x: 0, y: 0 }, 1500));
  assert(stepPickupSelection(grid, 10, { x: 1, y: 0 }, 1510), "new direction");
});

test("the grid closes out of reach, on another level, or when empty", () => {
  const { grid } = opened();
  const world = createFixtureWorld();
  const entity = addPlayer(world, "self", { x: 5, y: 5, z: 1 });
  const player = (x: number, y: number, z = 1) =>
    Object.assign(entity, { x, y, z });
  const reason = (p: ReturnType<typeof player> | undefined, count = 3) =>
    closeReason(grid, p, count);
  assertEquals(reason(player(5, 5)), null);
  assertEquals(reason(player(6, 5)), null, "own tile");
  assertEquals(reason(player(7, 6)), null, "diagonal");
  assertEquals(reason(player(8, 5)), "out of reach");
  assertEquals(reason(player(5, 5, 2)), "out of reach");
  assertEquals(reason(player(5, 5), 0), "nothing left");
  assertEquals(reason(undefined), "no entity");
  closePickupGrid(grid);
  assertEquals(
    reason(player(20, 20)),
    null,
    "a closed grid never closes again",
  );
});

test("the selection stays on a stack after another entity took one", () => {
  const { grid } = opened();
  grid.selected = 9;
  grid.top = 1;
  clampSelection(grid, 4);
  assertEquals([grid.selected, grid.top], [3, 0]);
});
