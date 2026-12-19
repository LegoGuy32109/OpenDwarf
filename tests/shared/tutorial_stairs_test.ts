import { expect, test } from "bun:test";
import { addStack, inventoryOf, STONE_ITEM } from "../../src/shared/items.js";
import { setHeldItem } from "../../src/shared/held-item.js";
import {
  PROTECTED_BRICK,
  STAIR_EAST,
  STAIR_NORTH,
} from "../../src/shared/materials.js";
import { DEATH_FADE_TICKS } from "../../src/shared/melee.js";
import { miningRefusal } from "../../src/shared/mining.js";
import { placeRefusal } from "../../src/shared/placing.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { UPPER_ROOM_Z } from "../../src/shared/single-plane.js";
import { surfaceAt } from "../../src/shared/surface.js";
import { OPEN, readTile, STONE, writeTile } from "../../src/shared/terrain.js";
import { createVisibility } from "../../src/shared/visibility.js";
import {
  openTutorialGate,
  TUTORIAL_DUMMY,
  TUTORIAL_GATE,
  tutorialDungeon,
  UPPER_CHECKPOINT,
} from "../../src/shared/tutorial-dungeon.js";
import { renderPosition } from "../../src/shared/world.js";

test.each([-1, 1])(
  "sprinting on stairs with dy=%i keeps the rendered camera target continuous",
  (dy) => {
    const sim = createSimulation(tutorialDungeon());
    const { world } = sim;
    const player = sim.join("runner");
    const gate = TUTORIAL_GATE[1];
    const approaching = { ...gate, y: gate.y + 1 };
    const destination = dy > 0 ? approaching : UPPER_CHECKPOINT;
    const start = dy > 0 ? UPPER_CHECKPOINT : approaching;
    Object.assign(player, start, { previousX: start.x, previousY: start.y });
    openTutorialGate(world, player.id);
    sim.input(player.id, { x: 0, y: dy }, true);

    let largestJump = 0;
    for (let i = 0; i < 120 && (destination.y - player.y) * dy > 0; i++) {
      const before = renderPosition(player, world.tick + 0.99999);
      sim.advanceTicks();
      const after = renderPosition(player, world.tick);
      largestJump = Math.max(largestJump, Math.abs(after.y - before.y));
    }
    expect(player.z).toBe(destination.z);
    expect((player.y - destination.y) * dy).toBeGreaterThanOrEqual(0);
    expect(largestJump).toBeLessThan(0.0001);
  },
);

test("the first sword hit opens the protected gate for the session", () => {
  const sim = createSimulation(tutorialDungeon());
  const player = sim.join("first");
  const gate = () =>
    TUTORIAL_GATE.map(({ x, y, z }) => readTile(sim.world, x, y, z));
  Object.assign(player, { x: TUTORIAL_DUMMY.x, y: TUTORIAL_DUMMY.y - 1 });
  expect(miningRefusal(sim.world, player, TUTORIAL_GATE[1])).toBe(
    "nothing to mine",
  );
  sim.input(player.id, { x: 0, y: -1 });
  sim.advanceTicks(40);
  expect(player.z).toBe(1);
  expect(player.y).toBeGreaterThan(23.5);
  expect(gate()).toEqual([PROTECTED_BRICK, PROTECTED_BRICK, PROTECTED_BRICK]);

  sim.input(player.id, { x: 0, y: 0 });
  Object.assign(player, TUTORIAL_DUMMY, {
    x: TUTORIAL_DUMMY.x - 1,
    vx: 0,
    vy: 0,
  });
  setHeldItem(sim.world, player.id, "stone sword");
  sim.advanceTicks(50);
  expect(gate()).toEqual([OPEN, OPEN, OPEN]);
  expect(sim.world.players["tutorial-dummy"]).toMatchObject(TUTORIAL_DUMMY);
  expect(sim.world.players["training-dummy"]).toBeUndefined();
  expect(sim.join("visitor").z).toBe(1);
  expect(gate()).toEqual([OPEN, OPEN, OPEN]);
});

test("stairs commit one level at a time, protect the flight, and unlock a checkpoint for one dwarf", () => {
  const sim = createSimulation(tutorialDungeon());
  const player = sim.join("first");
  const visitor = sim.join("visitor");
  Object.assign(player, TUTORIAL_DUMMY, { y: 26 });
  setHeldItem(sim.world, player.id, "stone sword");
  sim.advanceTicks(50);

  // Walk diagonally against the right sidewall while crossing the uphill edges.
  Object.assign(player, { x: TUTORIAL_GATE[2].x, y: TUTORIAL_GATE[2].y });
  sim.input(player.id, { x: 1, y: -1 });
  const elevations = [player.z];
  for (let tick = 0; tick < 165; tick++) {
    sim.advanceTicks();
    if (elevations.at(-1) !== player.z) elevations.push(player.z);
    if (player.z === UPPER_ROOM_Z && player.y < 18.5) break;
  }
  expect(elevations).toEqual([1, 2, 3, 4]);
  expect(player.y).toBeLessThan(18.5);

  sim.input(player.id, { x: 0, y: 0 });
  Object.assign(player, { x: UPPER_CHECKPOINT.x, y: 19, vx: 0, vy: 0 });
  addStack(inventoryOf(player), STONE_ITEM, 1);
  setHeldItem(sim.world, player.id, STONE_ITEM);
  expect(
    placeRefusal(sim.world, player, { x: UPPER_CHECKPOINT.x, y: 20, z: 4 }),
  ).toBe(
    "Something is in the way",
  );
  expect(
    placeRefusal(sim.world, player, { x: UPPER_CHECKPOINT.x, y: 20, z: 3 }),
  ).toBe(
    "out of reach",
  );

  sim.input(player.id, { x: 0, y: 1 });
  for (let tick = 0; tick < 100 && player.z > 1; tick++) sim.advanceTicks();
  expect(player.z).toBe(1);

  // The networking adapter restores the same dwarf object after reconnecting.
  sim.leave(player.id);
  sim.world.players[player.id] = player;
  sim.input(player.id, { x: 0, y: 0 });
  for (const dwarf of [player, visitor]) {
    dwarf.health = 0;
    dwarf.hitTick = sim.world.tick;
  }
  sim.advanceTicks(DEATH_FADE_TICKS + 1);
  expect(player).toMatchObject(UPPER_CHECKPOINT);
  expect(visitor).toMatchObject({ z: 1 });
});

test("a tread is a raised climb target with the same surface before and after climbing", () => {
  const sim = createSimulation(tutorialDungeon());
  const { world } = sim;
  const player = sim.join("first");
  const { x, y, z } = TUTORIAL_GATE[1];
  writeTile(world, x, y, z, OPEN);
  Object.assign(player, { x, y, z });
  const tread = (row: number) =>
    surfaceAt(world, x, row, player.z, "master", createVisibility());
  expect(tread(y - 1)).toMatchObject({ z, material: STAIR_NORTH });
  expect(tread(y - 2)).toBeNull();

  sim.input(player.id, { x: 0, y: -1 });
  writeTile(world, x, y - 1, z, STAIR_EAST);
  sim.advanceTicks(25);
  expect(player.z).toBe(z);
  writeTile(world, x, y - 1, z, STAIR_NORTH);
  writeTile(world, x, y, z + 1, STONE);
  sim.advanceTicks(25);
  expect(player.z).toBe(z);
  writeTile(world, x, y, z + 1, OPEN);
  while (player.z === z && world.tick < 100) sim.advanceTicks();

  expect(player.z).toBe(z + 1);
  expect(tread(y - 1)).toMatchObject({ z, material: STAIR_NORTH });
  expect(tread(y - 2)).toMatchObject({ z: z + 1, material: STAIR_NORTH });
});
