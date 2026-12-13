import { expect, test } from "bun:test";
import {
  beyondSafeApproach,
  caveRoutes,
  caveSpawnFilter,
  caveSteering,
} from "../../src/shared/cave-navigation.js";
import { createSimulation } from "../../src/shared/simulation.js";
import {
  hasLineOfSight,
  visibilityPosition,
} from "../../src/shared/visibility.js";
import { OPEN, readTile, STONE, writeTile } from "../../src/shared/terrain.js";
import { buildWorld } from "../../src/shared/world-builder.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";
import { ensureChunk } from "../../src/shared/terrain.js";
import { addPlayer } from "../../src/shared/world.js";
import { drainSounds } from "../../src/shared/sound.js";

test("the normal cave leaves the approach empty and spawns one hidden, connected pack beyond it", () => {
  const sim = createSimulation(roomRecipe(), {
    combat: true,
    caveMobs: true,
    random: () => 0,
  });
  const player = sim.join("dwarf");
  const mobs = () =>
    Object.values(sim.world.players).filter((entity) =>
      entity.monster && entity.monster !== "bat"
    );
  sim.advanceTicks(80);
  expect(mobs()).toEqual([]);
  expect(player.health).toBe(6);

  Object.assign(player, { x: 36, y: 12 });
  sim.advanceTicks(40);
  const pack = mobs();
  expect(pack.map((mob) => mob.monster)).toEqual(["skeleton", "spider"]);
  const origin = visibilityPosition(player, sim.world.tick);
  const reachable = caveRoutes(sim.world, origin, 31, 3000);
  for (const mob of pack) {
    const distance = Math.hypot(mob.x - player.x, mob.y - player.y);
    expect(distance).toBeGreaterThanOrEqual(8);
    expect(beyondSafeApproach(mob.x, mob.y)).toBe(true);
    expect(readTile(sim.world, mob.x, mob.y, mob.z)).toBe(OPEN);
    expect(reachable.some((at) => at.x === mob.x && at.y === mob.y)).toBe(true);
    if (distance <= 12) {
      expect(hasLineOfSight(sim.world, origin, mob)).toBe(false);
    }
  }

  // A live monster cannot force generation around its own feet.
  pack[0].x = 500;
  sim.advanceTicks(40);
  expect(sim.world.chunks.has("31,1")).toBe(false);
  expect(mobs()).toHaveLength(2);
  for (const mob of pack) {
    mob.health = 0;
    mob.hitTick = sim.world.tick;
  }
  sim.advanceTicks(100);
  expect(mobs()).toEqual([]);
});

test("a blocked direct route takes a side step, then updates when mining opens the wall", () => {
  const { world } = buildWorld(authoredRecipe(16, { generator: true }));
  ensureChunk(world, 2, 0);
  for (let y = 6; y < 12; y++) {
    for (let x = 34; x <= 40; x++) writeTile(world, x, y, 1, OPEN);
  }
  for (let y = 6; y <= 10; y++) writeTile(world, 37, y, 1, STONE);
  const enemy = { x: 36, y: 9, z: 1 };
  const target = { x: 38, y: 9, z: 1 };
  const steer = caveSteering(world, enemy);
  expect(steer(target)).toEqual({ x: 36, y: 10, z: 1 });
  writeTile(world, 37, 9, 1, OPEN);
  expect(steer(target)).toEqual(target);
});

test("a pursuing mob follows the last seen position when the dwarf ducks behind stone", () => {
  const sim = createSimulation(roomRecipe(), {
    combat: true,
    caveMobs: true,
    random: () => 0.2,
  });
  const player = sim.join("dwarf");
  Object.assign(player, { x: 36, y: 12 });
  sim.advanceTicks(40);
  const mob = Object.values(sim.world.players).find((entity) =>
    entity.monster === "skeleton"
  );
  if (!mob) throw new Error("Expected a skeleton in the roaming pack");
  for (let y = 7; y <= 13; y++) {
    for (let x = 36; x <= 46; x++) writeTile(sim.world, x, y, 1, OPEN);
  }
  for (let x = 39; x <= 45; x++) writeTile(sim.world, x, 10, 1, STONE);
  Object.assign(mob, { x: 40, y: 9, vx: 0, vy: 0 });
  Object.assign(player, { x: 44, y: 9 });
  drainSounds(sim.world);
  const before = mob.x;
  sim.advanceTicks(3);
  expect(mob.x).toBeGreaterThan(before);
  expect(
    drainSounds(sim.world).filter((sound) =>
      sound.source === mob.id && sound.tags.includes("skeleton-ambient")
    ),
  ).toHaveLength(1);
  Object.assign(player, { x: 38, y: 12 });
  expect(hasLineOfSight(sim.world, { x: 40, y: 9, z: 1 }, player)).toBe(false);
  const whenHidden = mob.x;
  sim.advanceTicks(12);
  expect(mob.x).toBeGreaterThan(whenHidden + 0.3);
  expect(mob.y).toBeCloseTo(9);
});

test("spawn searches use current sight, distance and occupancy for each group member", () => {
  const { world } = buildWorld(authoredRecipe(16));
  const viewer = addPlayer(world, "dwarf", { x: 1, y: 4, z: 1 });
  const canSpawn = () => caveSpawnFilter(world, [viewer]);
  const tile = { x: 10, y: 4, z: 1 };
  expect(canSpawn()(tile)).toBe(false); // In sight.
  writeTile(world, 5, 4, 1, STONE);
  expect(canSpawn()(tile)).toBe(true);
  viewer.x = 3;
  expect(canSpawn()(tile)).toBe(false); // Too close even behind stone.
  viewer.x = 2;
  expect(canSpawn()(tile)).toBe(true); // Exactly eight tiles, out of sight.

  const partner = addPlayer(world, "first-pack-member", { ...tile, x: 10.5 });
  expect(canSpawn()(tile)).toBe(false);
  partner.z++;
  expect(canSpawn()(tile)).toBe(true);
  partner.z--;
  partner.health = 0;
  expect(canSpawn()(tile)).toBe(true);
  writeTile(world, 5, 4, 1, OPEN);
  expect(canSpawn()(tile)).toBe(false); // The mined wall now reveals the tile.
});
