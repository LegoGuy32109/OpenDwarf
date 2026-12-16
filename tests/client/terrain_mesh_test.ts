import { test } from "bun:test";
import { assert, assertEquals } from "@std/assert";
import {
  buildTerrainMesh,
  FLOATS_PER_QUAD,
  meshIsFresh,
} from "../../src/client/terrain-mesh.js";
import { createChunkGenerator } from "../../src/shared/generation.js";
import {
  emitEdgeShadow,
  type EmitShadow,
} from "../../src/client/terrain-edge.js";
import { GOLD_ORE } from "../../src/shared/materials.js";
import { applyReveal } from "../../src/shared/reveal.js";
import { elevationMask, surfaceAt } from "../../src/shared/surface.js";
import {
  CHUNK_CELLS,
  chunkIndex,
  createChunkData,
  ensureChunk,
  OPEN,
  setChunk,
  STONE,
  touchChunk,
  unloadChunk,
  writeTile,
} from "../../src/shared/terrain.js";
import { createVisibility } from "../../src/shared/visibility.js";
import { createFixtureWorld as createWorld } from "../../src/shared/world-builder.js";

const visibility = createVisibility();
const Z = 3;

function loadedWorld() {
  const world = createWorld();
  world.generateChunk = createChunkGenerator(7);
  for (let cy = -1; cy <= 2; cy++) {
    for (let cx = -1; cx <= 2; cx++) ensureChunk(world, cx, cy);
  }
  return world;
}

test("a mesh holds the tiles and edge shading of its chunk", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  let tiles = 0;
  let edges = 0;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (surfaceAt(world, x, y, Z, "master", visibility)) tiles++;
      if (elevationMask(world, x, y, Z, "master", visibility)) edges++;
    }
  }
  assertEquals(mesh.tiles, tiles);
  assertEquals(
    mesh.parts.floor.length / FLOATS_PER_QUAD,
    tiles,
  );
  assertEquals(mesh.parts.edge.length / FLOATS_PER_QUAD, edges);
});

test("a planar ore wall casts across a chunk seam and mining removes its shadow", () => {
  const world = createWorld();
  world.planeZ = 1;
  for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const ground = createChunkData(OPEN);
    ground.fill(STONE, 0, chunkIndex(0, 0, 1));
    setChunk(world, cx, cy, ground);
  }
  writeTile(world, 16, 5, 1, GOLD_ORE);
  const mesh = buildTerrainMesh(world, 0, 0, 1, visibility);
  assertEquals(mesh.parts.edge.length / FLOATS_PER_QUAD, 2);
  assertEquals(mesh.parts.edge[0], 15.5 * 64);
  writeTile(world, 16, 5, 1, OPEN);
  assert(!meshIsFresh(mesh, world, 0, 0, 1));
  assertEquals(
    buildTerrainMesh(world, 0, 0, 1, visibility).parts.edge.length,
    0,
  );
});

test("the planar atlas draws only the known floor quadrant at a sight boundary", () => {
  const world = createWorld();
  world.planeZ = 1;
  const quads: Parameters<EmitShadow>[] = [];
  const emit: EmitShadow = (...quad) => quads.push(quad);
  const wall = { z: 1, depth: 0, seen: "visible", material: STONE };
  const floor = { z: 0, depth: 0, seen: "remembered", material: STONE };
  emitEdgeShadow(
    world,
    0,
    0,
    1,
    "entity",
    visibility,
    (x, y) => y === 0 ? (x === 0 ? wall : floor) : null,
    emit,
  );
  assertEquals(quads, [[64, 32, 32, [0.5, 3 / 15, 0.5, 1 / 30]]]);
  emitEdgeShadow(world, 0, 0, 1, "entity", visibility, () => floor, emit);
  assertEquals(quads.length, 1);
});

test("unknown corners select the fog frame without changing wall shadows", () => {
  const world = createWorld();
  world.planeZ = 1;
  const wall = { z: 1, depth: 0, seen: "visible", material: STONE };
  const floor = { z: 0, depth: 0, seen: "remembered", material: STONE };
  const fog: Parameters<EmitShadow>[] = [];
  const edges: Parameters<EmitShadow>[] = [];
  emitEdgeShadow(
    world,
    0,
    0,
    1,
    "entity",
    visibility,
    (x, y) => x === 0 ? (y === 0 ? wall : floor) : null,
    (...quad) => edges.push(quad),
    (...quad) => fog.push(quad),
  );
  assertEquals(edges, [[32, 64, 32, [0, 3 / 15 + 1 / 30, 0.5, 1 / 30]]]);
  assertEquals(fog, [[32, 32, 64, [0, 9 / 15, 1, 1 / 15]]]);
});

test("a mesh stays fresh while nothing it reads changes", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  assert(meshIsFresh(mesh, world, 0, 0, Z));
  // A far chunk, and the chunks to the left and above, are not read.
  writeTile(world, 40, 40, Z, STONE);
  writeTile(world, -1, 5, Z, OPEN);
  writeTile(world, 5, -1, Z, OPEN);
  assert(meshIsFresh(mesh, world, 0, 0, Z));
});

test("a mesh is stale after a tile write in its chunk or a chunk it reads across", () => {
  for (
    const [x, y] of [[5, 5], [16, 5], [5, 16], [16, 16]] as const
  ) {
    const world = loadedWorld();
    writeTile(world, x, y, Z, STONE);
    const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
    const before = world.chunks.size;
    const material = writeTile(world, x, y, Z, OPEN) ? OPEN : STONE;
    assertEquals(world.chunks.size, before);
    assertEquals(material, OPEN, `tile ${x},${y} was already open`);
    assert(!meshIsFresh(mesh, world, 0, 0, Z), `write at ${x},${y}`);
  }
});

test("a mesh is stale after a level change", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  assert(!meshIsFresh(mesh, world, 0, 0, Z + 1));
  assert(!meshIsFresh(mesh, world, 0, 0, Z - 1));
});

test("a mesh is stale after a chunk it reads loads, unloads or is replaced", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  setChunk(world, 1, 0, createChunkData(OPEN));
  assert(!meshIsFresh(mesh, world, 0, 0, Z), "replaced");
  const again = buildTerrainMesh(world, 0, 0, Z, visibility);
  assert(meshIsFresh(again, world, 0, 0, Z));
  assert(unloadChunk(world, 1, 1));
  assert(!meshIsFresh(again, world, 0, 0, Z), "unloaded");
  const missing = buildTerrainMesh(world, 0, 0, Z, visibility);
  ensureChunk(world, 1, 1);
  assert(!meshIsFresh(missing, world, 0, 0, Z), "loaded");
});

test("a mesh is stale after a guest reveal changes a held chunk", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  const delta = new Uint8Array(CHUNK_CELLS);
  delta[0] = OPEN;
  applyReveal(world, new Map([["0,0", delta]]));
  assert(!meshIsFresh(mesh, world, 0, 0, Z));
});

test("touchChunk marks an in-place edit", () => {
  const world = loadedWorld();
  const mesh = buildTerrainMesh(world, 0, 0, Z, visibility);
  touchChunk(ensureChunk(world, 0, 0));
  assert(!meshIsFresh(mesh, world, 0, 0, Z));
});

test("mining a tile changes the rebuilt mesh", () => {
  const world = loadedWorld();
  const before = buildTerrainMesh(world, 0, 0, Z, visibility);
  // Open a column from the surface down, so the tile's surface changes depth.
  for (let z = Z; z >= 0; z--) writeTile(world, 8, 8, z, OPEN);
  const after = buildTerrainMesh(world, 0, 0, Z, visibility);
  assert(
    after.parts.edge.length !== before.parts.edge.length ||
      after.parts.bands.length !== before.parts.bands.length ||
      after.tiles !== before.tiles,
  );
});
