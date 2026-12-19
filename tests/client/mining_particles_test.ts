import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import { createTerrainParticles } from "../../src/client/terrain-particles.js";
import { OPEN, STONE, writeTile } from "../../src/shared/terrain.js";
import { FLOOR_Z, PLAY_Z } from "../../src/shared/single-plane.js";
import { createVisibility } from "../../src/shared/visibility.js";
import {
  openTutorialGate,
  tutorialDungeon,
} from "../../src/shared/tutorial-dungeon.js";
import {
  buildWorld,
  createFixtureWorld,
} from "../../src/shared/world-builder.js";

test("digging alternates between opposite edges before the tile opens", () => {
  const world = createFixtureWorld();
  world.planeZ = PLAY_Z;
  writeTile(world, 4, 4, PLAY_Z, STONE);
  const entry = { id: "self", x: 4, y: 4, z: PLAY_Z, progress: 0 };
  const scene = {
    world,
    viewMode: "master" as const,
    viewZ: PLAY_Z,
    visibility: createVisibility(),
    mining: [entry],
  };
  const particles = createTerrainParticles();
  const first = particles.frame(scene, 0, true);
  assertEquals(first.length, 2);
  assert(first.some(({ y }) => y < 4.2));
  assert(first.some(({ y }) => y > 4.8));
  const shades = first.map(({ shade }) => shade);
  assert(shades.every((shade) => shade >= 0.65 && shade <= 1));

  entry.progress = 0.119;
  assertEquals(
    particles.frame(scene, 119, true).map(({ shade }) => shade),
    shades,
  );
  entry.progress = 0.12;
  const second = particles.frame(scene, 120, true);
  assertEquals(second.length, 4);
  assert(second.some(({ x }) => x > 4.8));
  assert(second.some(({ x }) => x < 4.2));
  const farther = particles.frame(scene, 270, true);
  assert(farther.some(({ x }) => x > 4.89));
  assert(farther.some(({ x }) => x < 4.11));
  assertEquals(particles.frame(scene, 271, false).length, 0);
});

test("sprint chips sample the floor, fly backward and upward, and stop with terrain particles off", () => {
  const world = createFixtureWorld();
  world.planeZ = PLAY_Z;
  writeTile(world, 5, 5, FLOOR_Z, STONE);
  writeTile(world, 5, 5, PLAY_Z, OPEN);
  const scene = {
    world,
    viewMode: "master" as const,
    viewZ: PLAY_Z,
    visibility: createVisibility(),
  };
  const particles = createTerrainParticles();
  const runner = { id: "runner", x: 5, y: 5, z: PLAY_Z };
  assertEquals(particles.frame(scene, 0, true, [runner]).length, 0);
  runner.x += 0.1;
  const kicked = particles.frame(scene, 40, true, [runner]);
  assertEquals(kicked.length, 2);
  assert(kicked.every(({ sprint, size }) => sprint && size <= 3 / 16));
  const starts = kicked.map(({ x, y }) => ({ x, y }));
  const inFlight = particles.frame(scene, 150, true, [runner]);
  assertEquals(inFlight.length, 2);
  assert(inFlight.every(({ x, y }, i) => x < starts[i].x && y < starts[i].y));
  assertEquals(particles.frame(scene, 160, false, [runner]).length, 0);
  assertEquals(particles.frame(scene, 170, true, [runner]).length, 0);
});

test("the three tutorial gate bricks release one burst each", () => {
  const { world } = buildWorld(tutorialDungeon());
  const scene = {
    world,
    viewMode: "master" as const,
    viewZ: PLAY_Z,
    visibility: createVisibility(),
  };
  const particles = createTerrainParticles();
  assertEquals(particles.frame(scene, 0, true).length, 0);
  assert(openTutorialGate(world, "self"));
  const broken = particles.frame(scene, 50, true);
  assertEquals(broken.length, 36);
  assert(broken.every(({ brick }) => brick));
  assert(!openTutorialGate(world, "self"));
  assertEquals(particles.frame(scene, 100, true).length, 36);
  assertEquals(particles.frame(scene, 500, true).length, 0);
});
