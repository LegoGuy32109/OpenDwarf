import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import { buildWorld, worldBuilder } from "../../src/shared/world-builder.js";
import { OPEN, STONE, writeTile } from "../../src/shared/terrain.js";
import {
  createVisibility,
  recomputeVisibility,
} from "../../src/shared/visibility.js";
test("planar sight reveals play cells and support without upper-level or floor-ray leaks", () => {
  const { world } = buildWorld(
    worldBuilder().planar().base(OPEN).fill({
      minX: 0,
      maxX: 15,
      minY: 0,
      maxY: 15,
      minZ: 1,
      maxZ: 1,
    }, OPEN).fill(
      { minX: 5, maxX: 5, minY: 0, maxY: 15, minZ: 1, maxZ: 1 },
      STONE,
    ).spawn({ x: 3, y: 4, z: 1 }).definition(),
  );
  const sight = createVisibility();
  recomputeVisibility(world, sight, { x: 3, y: 4, z: 1 });
  assert(sight.visible.has("4,4,1"));
  assert(sight.visible.has("4,4,0"));
  assert(sight.visible.has("5,4,1"));
  assert(!sight.visible.has("6,4,1"));
  assert(!sight.visible.has("6,4,0"));
  assert([...sight.visible].every((k) => ["0", "1"].includes(k.split(",")[2])));
  recomputeVisibility(world, sight, { x: 7, y: 4, z: 1 });
  assert(sight.memory.has("4,4,1"));
  assertEquals(sight.visible.has("6,4,1"), true);
});

test("a wall seen from an adjacent open cell reveals its own floor without revealing the cell beyond", () => {
  const { world } = worldBuilder().planar().base(OPEN)
    .tile({ x: 4, y: 3, z: 1 }, STONE)
    .tile({ x: 4, y: 4, z: 1 }, STONE).build();
  const sight = createVisibility();
  recomputeVisibility(world, sight, { x: 3, y: 3, z: 1 });
  assert(sight.visible.has("3,4,1"));
  assert(sight.visible.has("4,4,1"));
  assert(sight.visible.has("4,4,0"));
  assert(!sight.visible.has("5,5,1"));
  assert(!sight.visible.has("5,5,0"));
});

test("an opened diagonal stays visible through either open side of its corner", () => {
  const at = { x: 6, y: 6, z: 1 };
  const { world } = worldBuilder().planar().base(STONE).tile(at, OPEN)
    .tile({ x: 7, y: 6, z: 1 }, OPEN)
    .tile({ x: 8, y: 4, z: 1 }, OPEN).build();
  const sight = createVisibility();
  const refresh = () => {
    sight.sample = "";
    recomputeVisibility(world, sight, at);
  };

  refresh();
  assert(sight.visible.has("7,5,1"));
  writeTile(world, 7, 5, 1, OPEN);
  refresh();
  assert(sight.visible.has("7,5,1"));
  assert(sight.visible.has("7,5,0"));
  assert(!sight.visible.has("7,4,1"));
  assert(!sight.visible.has("8,4,1"));

  writeTile(world, 7, 6, 1, STONE);
  refresh();
  assert(!sight.visible.has("7,5,1"));
  assert(sight.memory.has("7,5,1"));

  writeTile(world, 6, 5, 1, OPEN);
  refresh();
  assert(sight.visible.has("7,5,1"));
});
