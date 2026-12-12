import { expect, test } from "bun:test";
import { createBatAI } from "../../src/shared/cave-bats.js";
import {
  enableLocomotion,
  speedTilesPerSecond,
} from "../../src/shared/locomotion.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { drainSounds, recordSound } from "../../src/shared/sound.js";
import { OPEN, STONE, writeTile } from "../../src/shared/terrain.js";
import { addPlayer, advanceTicks } from "../../src/shared/world.js";
import { worldBuilder } from "../../src/shared/world-builder.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";

function passage(aroundCorner: boolean) {
  const { world } = worldBuilder().planar().base(STONE).bounds({
    minX: 32,
    maxX: 47,
    minY: 0,
    maxY: 15,
    minZ: 0,
    maxZ: 7,
  }).build();
  for (let x = 33; x <= 44; x++) writeTile(world, x, 9, 1, OPEN);
  writeTile(world, 41, 9, 1, STONE);
  if (aroundCorner) {
    for (let x = 40; x <= 42; x++) writeTile(world, x, 10, 1, OPEN);
  }
  const bat = enableLocomotion(addPlayer(world, "bat", { x: 40, y: 9, z: 1 }));
  bat.monster = "bat";
  const act = createBatAI(world, bat, () => 0);
  return { world, bat, act };
}

test("bats drift if a wall seals off a sound and sprint if it reaches them around a corner", () => {
  for (const aroundCorner of [false, true]) {
    const { world, bat, act } = passage(aroundCorner);
    advanceTicks(world);
    recordSound(world, {
      x: 42,
      y: 9,
      z: 1,
      source: "dwarf",
      tags: ["step", "run"],
    });
    act();
    expect(drainSounds(world)).toHaveLength(1);
    for (let i = 0; i < 7; i++) {
      advanceTicks(world);
      act();
    }
    const velocity = Math.hypot(bat.vx ?? 0, bat.vy ?? 0);
    if (aroundCorner) {
      expect(bat.x).toBeLessThan(39.6);
      expect(velocity).toBeCloseTo(speedTilesPerSecond(true) * 2);
    } else {
      expect(velocity).toBeCloseTo(speedTilesPerSecond() / 6);
    }
  }
});

test("a bat spawns independently of the hostile pack beyond the spawn approach", () => {
  const sim = createSimulation(roomRecipe(), {
    combat: true,
    caveMobs: true,
    random: () => 0,
  });
  const player = sim.join("dwarf");
  const bats = () =>
    Object.values(sim.world.players).filter((entity) =>
      entity.monster === "bat"
    );
  sim.advanceTicks(40);
  expect(bats()).toHaveLength(0);
  Object.assign(player, { x: 36, y: 12 });
  sim.advanceTicks(40);
  expect(bats()).toHaveLength(1);
  expect(bats()[0]).toMatchObject({ npc: true, health: 1 });
  expect(
    Object.values(sim.world.players).some((entity) =>
      entity.monster === "skeleton"
    ),
  ).toBe(true);
});

test("a ready sword ignores a bat until the player swings manually", () => {
  const sim = createSimulation(authoredRecipe(), { combat: true });
  const player = sim.join("dwarf");
  const bat = enableLocomotion(
    addPlayer(sim.world, "bat", { x: 7, y: 6, z: 1 }),
  );
  Object.assign(bat, { monster: "bat", npc: true, health: 1 });
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(50);
  expect(bat.health).toBe(1);
  expect(player.attackHitTick).toBeUndefined();
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 6 });
  sim.advanceTicks(10);
  expect(bat.health).toBe(0);
});
