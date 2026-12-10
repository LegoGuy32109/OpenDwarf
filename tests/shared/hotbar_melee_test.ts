import { expect, test } from "bun:test";
import { inventoryOf } from "../../src/shared/items.js";
import { heldItem } from "../../src/shared/mining.js";
import {
  DEATH_FADE_TICKS,
  ENCOUNTER_HEALTH,
  MELEE_WEAPONS,
  MONSTER_HEALTH,
  SWING_ANIMATION_TICKS,
  swingEntries,
  swingRecoveryStart,
} from "../../src/shared/melee.js";
import { ENCOUNTER_ROOMS } from "../../src/shared/encounter-rooms.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { STONE, writeTile } from "../../src/shared/terrain.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";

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
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(swingEntries(sim.world)).toEqual([]);
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(zombie.health).toBe(2);
  expect(skeleton.health).toBe(1);
  expect(player.facing).toEqual({ x: 1, y: 0 });
  sim.advanceTicks(2 * (SWING_ANIMATION_TICKS + 25));
  expect(sim.world.players[zombie.id]).toBeUndefined();
  expect(sim.world.players[skeleton.id]).toBeUndefined();
});

test("melee respects walls, facing, and friendly players", () => {
  const { sim, player, zombie, skeleton } = encounter();
  const friend = sim.join("friend");
  Object.assign(player, { x: 7.4, y: 7 });
  Object.assign(zombie, { x: 8.28, y: 7 });
  Object.assign(skeleton, { x: 6.45, y: 7 });
  Object.assign(friend, { x: 7.8, y: 7.24 });
  writeTile(sim.world, 8, 7, 1, STONE);
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(10);
  player.facing = { x: 1, y: 0 };
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: null });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(swingEntries(sim.world)[0]?.octant).toBe(0);
  expect(zombie.health).toBe(3);
  expect(skeleton.health).toBe(2);
  expect(friend.hitTick).toBeUndefined();
});

test("action presses are discarded through the full recovery even after changing items", () => {
  const { sim, player } = encounter();
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks();
  const swing = swingEntries(sim.world)[0];
  const end = swingRecoveryStart(swing);
  sim.enqueue(player.id, { type: "hotbar-select", slot: 1 });
  const recoveryTicks = MELEE_WEAPONS["stone sword"].recovery;
  sim.advanceTicks(end + recoveryTicks - sim.world.tick - 2);
  expect(heldItem(player)).toBe("pickaxe");
  writeTile(sim.world, 8, 7, 1, STONE);
  const mine = { type: "mine-hold", x: 8, y: 7, z: 1 };
  const results: unknown[] = [];
  const record = (result: Record<string, unknown>) => results.push(result.ok);
  sim.enqueue(player.id, mine, record);
  sim.advanceTicks();
  expect(swingEntries(sim.world)[0]).toEqual(swing);
  sim.enqueue(player.id, mine, record);
  sim.advanceTicks();
  expect(results).toEqual([false, true]);
  expect(swingEntries(sim.world)).toEqual([]);
});

test("a target whose body overlaps the sword still needs its center within five feet", () => {
  const { sim, player, zombie } = encounter();
  const windup = MELEE_WEAPONS["stone sword"].windup;
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  Object.assign(zombie, { x: player.x + 1.05, y: player.y });
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(windup + 1);
  expect(zombie.health).toBe(3);
  sim.advanceTicks(20);
  Object.assign(zombie, { x: player.x + 0.7, y: player.y - 0.7 });
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 7 });
  sim.advanceTicks(windup + 1);
  expect(zombie.health).toBe(2);
});

test("the skeleton pursues, plants for its tell, misses a retreat, then hits and respawns a defeated dwarf", () => {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
  });
  const player = sim.join("dwarf");
  const skeleton = sim.world.players["monster-skeleton"];
  const zombie = sim.world.players["monster-zombie"];
  Object.assign(player, { x: 21.5, y: 8 });
  sim.advanceTicks(10);
  expect(skeleton.x).toBeLessThan(24);
  expect(zombie.x).toBe(25);
  let swing = swingEntries(sim.world).find((entry) => entry.id === skeleton.id);
  for (let attempts = 0; attempts < 50 && !swing; attempts++) {
    sim.advanceTicks();
    swing = swingEntries(sim.world).find((entry) => entry.id === skeleton.id);
  }
  if (!swing) throw new Error("Skeleton did not attack");
  expect(swing.kind).toBe("stone sword");
  const planted = skeleton.x;
  Object.assign(player, { x: 21, y: 9 });
  sim.advanceTicks(
    swing.startTick + MELEE_WEAPONS[swing.kind].windup - sim.world.tick,
  );
  expect(skeleton.x).toBe(planted);
  expect(player.health).toBe(ENCOUNTER_HEALTH);
  // A stationary target in reach gets hit on the next committed strike.
  Object.assign(player, { x: planted - 0.75, y: 8, health: 1 });
  sim.advanceTicks(30 + DEATH_FADE_TICKS);
  expect(player.x).toBeLessThan(20);
  expect(player.health).toBe(ENCOUNTER_HEALTH);
});

test("PvP needs manual swings and simultaneous lethal strikes count for both players", () => {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
  });
  const east = sim.join("east");
  const west = sim.join("west");
  Object.assign(east, { x: 16.8, y: 16, health: 1 });
  Object.assign(west, { x: 16, y: 16, health: 1 });
  for (const player of [east, west]) {
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  }
  sim.advanceTicks(25);
  expect(swingEntries(sim.world)).toEqual([]);
  for (const [player, octant] of [[east, 4], [west, 0]] as const) {
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.enqueue(player.id, { type: "sword-release", octant });
  }
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(east.health).toBe(0);
  expect(west.health).toBe(0);
  expect(east.hitTick).toBe(sim.world.tick);
  expect(west.hitTick).toBe(sim.world.tick);
  expect(swingEntries(sim.world)).toEqual([]);
  sim.input(east.id, { x: 1, y: 0 });
  sim.advanceTicks(DEATH_FADE_TICKS - 1);
  expect(east).toMatchObject({ health: 0, x: 16.8, y: 16 });
  sim.advanceTicks();
  expect(east.health).toBe(ENCOUNTER_HEALTH);
  expect(west.health).toBe(ENCOUNTER_HEALTH);
  expect(east.x).not.toBe(16.8);
});

for (const species of ["skeleton", "zombie"] as const) {
  test(`${species} respawns at full health when its home is clear`, () => {
    const sim = createSimulation(roomRecipe(1, { encounters: true }), {
      combat: true,
      encounters: true,
    });
    const player = sim.join("dwarf");
    const id = `monster-${species}`;
    const enemy = sim.world.players[id];
    const home = ENCOUNTER_ROOMS[species];
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
    sim.advanceTicks(11);
    Object.assign(player, { x: home.x - 0.75, y: home.y });
    enemy.health = 1;
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.enqueue(player.id, { type: "sword-release", octant: 0 });
    sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
    expect(sim.world.players[id]).toMatchObject({
      health: 0,
      x: home.x,
      y: home.y,
    });
    Object.assign(player, { x: home.x, y: home.y });
    sim.advanceTicks(DEATH_FADE_TICKS - 1);
    expect(sim.world.players[id]).toMatchObject({
      health: 0,
      x: home.x,
      y: home.y,
    });
    sim.advanceTicks();
    expect(sim.world.players[id]).toBeUndefined();
    sim.advanceTicks(35 - DEATH_FADE_TICKS);
    expect(sim.world.players[id]).toBeUndefined();
    Object.assign(player, { x: 17, y: 17 });
    sim.advanceTicks();
    expect(sim.world.players[id]).toMatchObject({
      x: home.x,
      y: home.y,
      health: MONSTER_HEALTH[species],
    });
    expect(swingEntries(sim.world).some((swing) => swing.id === id)).toBe(
      false,
    );
  });
}
