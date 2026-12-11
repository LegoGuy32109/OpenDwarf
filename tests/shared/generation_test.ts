import { test } from "bun:test";
import { assert, assertEquals, assertNotEquals } from "@std/assert";
import {
  CHUNK_CELLS,
  chunkIndex,
  chunkOreStyles,
  OPEN,
  STONE,
} from "../../src/shared/terrain.js";
import {
  COAL,
  DIAMOND,
  EMERALD,
  GOLD_ORE,
  IRON_ORE,
  LAPIS,
  ORE_FLIPS,
  ORE_STYLES,
  REDSTONE,
} from "../../src/shared/materials.js";
import {
  createChunkGenerator,
  generateAround,
  generateChunkData,
  generateInView,
  seedFromText,
} from "../../src/shared/generation.js";
import { createAuthoredWorld } from "../../src/shared/authored-terrain.js";
import { createFixtureWorld as createWorld } from "../../src/shared/world-builder.js";

/** Count each material per level over `size`×`size` chunks around the origin. */
function survey(seed: number, size: number) {
  const counts = Array.from({ length: 8 }, () => new Map<number, number>());
  for (let cy = 0; cy < size; cy++) {
    for (let cx = 0; cx < size; cx++) {
      const data = generateChunkData(seed, cx + 50, cy - 50);
      for (let z = 0; z < 8; z++) {
        for (let i = z * 256; i < (z + 1) * 256; i++) {
          counts[z].set(data[i], (counts[z].get(data[i]) ?? 0) + 1);
        }
      }
    }
  }
  return counts;
}

test("the same seed always gives the same chunk, and other seeds differ", () => {
  const a = generateChunkData(12345, 3, -4);
  const b = generateChunkData(12345, 3, -4);
  assertEquals(a.length, CHUNK_CELLS);
  assertEquals(a, b);
  assertNotEquals(a, generateChunkData(54321, 3, -4));
  assertNotEquals(a, generateChunkData(12345, 4, -4));
  assertEquals(seedFromText("session-a"), seedFromText("session-a"));
  assertNotEquals(seedFromText("session-a"), seedFromText("session-b"));
});

test("chunk order does not change generated terrain", () => {
  const forward = createChunkGenerator(7);
  const backward = createChunkGenerator(7);
  const first = forward(1, 1);
  backward(2, 2);
  backward(0, 1);
  assertEquals(backward(1, 1), first);
});

test("generated terrain has permanent stone support and unused air levels", () => {
  const counts = survey(99, 12);
  const total = 144 * 256;
  assertEquals(counts[0], new Map([[STONE, total]]));
  for (let z = 2; z < 8; z++) assertEquals(counts[z], new Map([[OPEN, total]]));
  const open = (counts[1].get(OPEN) ?? 0) / total;
  assert(open > 0.15 && open < 0.7, `play plane is ${open} open`);
});

test("caves continue across chunk borders", () => {
  const left = generateChunkData(5, 0, 0);
  const right = generateChunkData(5, 1, 0);
  let joined = 0;
  for (let z = 1; z <= 1; z++) {
    for (let y = 0; y < 16; y++) {
      if (
        left[chunkIndex(15, y, z)] === OPEN &&
        right[chunkIndex(0, y, z)] === OPEN
      ) joined++;
    }
  }
  assert(joined > 0, "an open tile at the border has an open neighbor");
});

test("all seven ores occur only on the plane at conservative frequencies", () => {
  const counts = survey(2026, 24);
  const ores = [COAL, IRON_ORE, GOLD_ORE, LAPIS, REDSTONE, DIAMOND, EMERALD];
  assertNoOre(counts, [0, 2, 3, 4, 5, 6, 7], ores);
  const frequency = (m: number) => (counts[1].get(m) ?? 0) / (24 * 24);
  for (const ore of ores) assert(frequency(ore) > 0);
  assert(frequency(COAL) > frequency(IRON_ORE));
  assert(frequency(IRON_ORE) > frequency(GOLD_ORE));
  assert(frequency(DIAMOND) < frequency(GOLD_ORE));
  assert(frequency(EMERALD) < frequency(DIAMOND));
  assert(frequency(DIAMOND) < 1);
  assert(
    ores.reduce((n, ore) => n + frequency(ore), 0) < 40,
    "density stays below 16 percent of a plane",
  );
});

test("ores come in clusters", () => {
  let clustered = 0;
  let ores = 0;
  for (let cx = 0; cx < 20; cx++) {
    const data = generateChunkData(77, cx, 0);
    for (let z = 1; z <= 1; z++) {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (data[chunkIndex(x, y, z)] !== COAL) continue;
          ores++;
          const near = [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 0],
            [0, -1, 0],
            [0, 0, 1],
            [
              0,
              0,
              -1,
            ],
          ].some(([dx, dy, dz]) =>
            x + dx >= 0 && x + dx < 16 && y + dy >= 0 && y + dy < 16 &&
            z + dz >= 0 && z + dz <= 7 &&
            data[chunkIndex(x + dx, y + dy, z + dz)] === COAL
          );
          if (near) clustered++;
        }
      }
    }
  }
  assert(ores > 100);
  assert(clustered / ores > 0.7, `${clustered} of ${ores} coal tiles touch`);
});

test("a generated vein shares a pattern and varies its tile flips", () => {
  const patterns = new Set<number>();
  const flips = new Set<number>();
  for (let cx = -12; cx < 12; cx++) {
    const chunk = generateChunkData(77, cx, 0);
    const styles = chunkOreStyles(chunk);
    const vein = [...chunk.keys()].filter((cell) => chunk[cell] === REDSTONE);
    if (!vein.length) continue;
    const columns = vein.map((cell) => styles![cell] - 1);
    assert(columns.every((column) => column >= 0 && column < ORE_STYLES));
    const pattern = Math.floor(columns[0] / ORE_FLIPS);
    assert(
      columns.every((column) => Math.floor(column / ORE_FLIPS) === pattern),
    );
    assertEquals(chunkOreStyles(generateChunkData(77, cx, 0)), styles);
    if (vein.length > 1) assert(new Set(columns).size > 1);
    patterns.add(pattern);
    for (const column of columns) flips.add(column % ORE_FLIPS);
  }
  assert(patterns.size > 1);
  assertEquals(flips.size, ORE_FLIPS);
});

test("generateAround creates missing chunks near a tile, nearest first, within the budget", () => {
  const world = createWorld();
  world.generateChunk = createChunkGenerator(1);
  assertEquals(generateAround(world, [{ x: 8, y: 8 }], 2), 2);
  // Chunk 0,0 is authored; the two nearest missing chunks are edge neighbors.
  assertEquals(world.chunks.size, 3);
  assertEquals(generateAround(world, [{ x: 8, y: 8 }], 100), 6);
  assertEquals(world.chunks.size, 9);
  assertEquals(generateAround(world, [{ x: 8, y: 8 }], 100), 0);
  assertEquals(generateAround(world, [{ x: -1, y: -1 }], 100), 5);
  assert(world.chunks.has("-2,-2"));
});

test("generation never replaces the authored area", () => {
  const world = createAuthoredWorld(32);
  const before = new Map(
    [...world.chunks].map(([key, data]) => [key, data.slice()]),
  );
  world.generateChunk = createChunkGenerator(3);
  generateAround(world, [{ x: 16, y: 16 }, { x: 2, y: 2 }], 100);
  for (const [key, data] of before) {
    assertEquals(world.chunks.get(key), data, `chunk ${key} is unchanged`);
  }
  assert(world.chunks.has("-1,-1"));
  assert(world.chunks.has("2,2"));
});

test("without a generator nothing is created", () => {
  const world = createWorld();
  assertEquals(generateAround(world, [{ x: 8, y: 8 }]), 0);
  assertEquals(world.chunks.size, 1);
});

test("generating a chunk takes a measured time", () => {
  const generate = createChunkGenerator(2026);
  generate(0, 0); // warm up the JIT
  const warm = generate.stats.chunks;
  const start = performance.now();
  for (let i = 0; i < 200; i++) generate(i, -i);
  const mean = (performance.now() - start) / 200;
  console.log(
    `generation: mean ${mean.toFixed(3)} ms per chunk, max ${
      generate.stats.maxMs.toFixed(3)
    } ms over ${generate.stats.chunks - warm} chunks`,
  );
  // A host tick lasts 50 ms; one chunk must stay a small part of it.
  assert(mean < 10, `mean ${mean} ms`);
});

test("generateInView fills the master view nearest the center first, within the budget", () => {
  const world = createWorld();
  world.generateChunk = createChunkGenerator(1);
  // A view 3 chunks wide (4 to 6) and 2 high (5 and 6), centered nearest chunk 5,5.
  const view = {
    minX: 4 * 16 + 8,
    minY: 5 * 16,
    maxX: 7 * 16 - 1,
    maxY: 7 * 16 - 1,
  };
  assertEquals(generateInView(world, view, 2), 2);
  assertEquals(
    [...world.chunks.keys()].filter((k) => k !== "0,0").sort(),
    ["5,5", "5,6"],
  );
  assertEquals(generateInView(world, view, 100), 4);
  assertEquals(generateInView(world, view, 100), 0);
  for (let cy = 5; cy <= 6; cy++) {
    for (let cx = 4; cx <= 6; cx++) assert(world.chunks.has(`${cx},${cy}`));
  }
  assertEquals(world.chunks.has("4,7"), false);
  assertEquals(generateInView(world, view, 0), 0);
});

test("generateInView creates nothing without a generator", () => {
  const world = createWorld();
  const view = { minX: 100, minY: 100, maxX: 200, maxY: 200 };
  assertEquals(generateInView(world, view), 0);
  assertEquals(world.chunks.size, 1);
});

function assertNoOre(
  counts: ReturnType<typeof survey>,
  levels: number[],
  materials: number[],
) {
  for (const z of levels) {
    for (const material of materials) {
      assertEquals(counts[z].get(material) ?? 0, 0);
    }
  }
}
