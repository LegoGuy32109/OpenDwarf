import { expect, test } from "bun:test";
import { inventoryOf } from "../../src/shared/items.js";
import { heldItem } from "../../src/shared/mining.js";
import { swingEntries } from "../../src/shared/melee.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { STONE, writeTile } from "../../src/shared/terrain.js";
import { authoredRecipe } from "../../src/shared/world-recipes.js";

function encounter() {
  const sim = createSimulation(authoredRecipe(16), { combat: true });
  const player = sim.join("dwarf");
  const zombie = sim.world.players["monster-zombie"];
  const skeleton = sim.world.players["monster-skeleton"];
  return { sim, player, zombie, skeleton };
}

test("hotbar selection uses one ten-tick timer and inventory stays in the bag", () => {
  const { sim, player } = encounter();
  expect(heldItem(player)).toBe("pickaxe");
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks();
  expect(player.hotbar?.pending?.readyTick).toBe(sim.world.tick + 10);
  let denied: unknown;
  sim.enqueue(
    player.id,
    { type: "sword-prepare" },
    (result) => denied = result.ok,
  );
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.enqueue(player.id, { type: "hotbar-select", slot: 2 });
  sim.advanceTicks(9);
  expect(denied).toBe(false);
  expect(heldItem(player)).toBe("pickaxe");
  sim.advanceTicks();
  expect(heldItem(player)).toBe("stone sword");
  sim.enqueue(player.id, { type: "hotbar-assign", slot: 2, kind: "pickaxe" });
  sim.advanceTicks();
  expect(player.hotbar?.slots).toEqual(["stone sword", "pickaxe", "pickaxe"]);
  expect(heldItem(player)).toBe("stone sword");
  expect(inventoryOf(player).filter((stack) => stack.kind === "pickaxe"))
    .toEqual([
      { kind: "pickaxe", count: 1 },
    ]);
});

test("a manual sword cleaves two bodies in its arc and auto-attacks while stationary", () => {
  const { sim, player, zombie, skeleton } = encounter();
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  sim.enqueue(player.id, { type: "sword-prepare" });
  Object.assign(zombie, { x: 7.8, y: 7.28 });
  Object.assign(skeleton, { x: 7.8, y: 6.72 });
  sim.advanceTicks(4);
  expect(swingEntries(sim.world)).toEqual([]);
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(4);
  expect(zombie.health).toBe(2);
  expect(skeleton.health).toBe(1);
  expect(player.facing).toEqual({ x: 1, y: 0 });
  sim.advanceTicks(25);
  expect(sim.world.players[zombie.id]).toBeUndefined();
  expect(sim.world.players[skeleton.id]).toBeUndefined();
});

test("melee respects walls, facing, and friendly players", () => {
  const { sim, player, zombie, skeleton } = encounter();
  const friend = sim.join("friend");
  Object.assign(player, { x: 7.4, y: 7 });
  Object.assign(zombie, { x: 8.53, y: 7 });
  Object.assign(skeleton, { x: 6.45, y: 7 });
  Object.assign(friend, { x: 7.8, y: 7.24 });
  writeTile(sim.world, 8, 7, 1, STONE);
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(10);
  player.facing = { x: 1, y: 0 };
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: null });
  sim.advanceTicks(4);
  expect(swingEntries(sim.world)[0]?.octant).toBe(0);
  expect(zombie.health).toBe(3);
  expect(skeleton.health).toBe(2);
  expect(friend.hitTick).toBeUndefined();
});
