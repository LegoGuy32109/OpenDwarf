import { test } from "bun:test";
import { createOpenField as field } from "./fixtures.ts";
import { assert, assertEquals } from "@std/assert";
import { addPlayer, advanceTicks, TICK_MS } from "../../src/shared/world.js";
import {
  COAL,
  DIAMOND,
  EMERALD,
  GOLD_ORE,
  IRON_ORE,
  LAPIS,
  materialInfo,
  REDSTONE,
} from "../../src/shared/materials.js";
import {
  drainTileChanges,
  OPEN,
  readTile,
  STONE,
  UNKNOWN,
  writeTile,
} from "../../src/shared/terrain.js";
import {
  cancelMining,
  decalFrame,
  miningActions,
  miningCancelReason,
  miningEntries,
  miningTicks,
  startMining,
  stepMining,
} from "../../src/shared/mining.js";
import { setHeldItem } from "../../src/shared/held-item.js";
import { addStack, inventoryOf } from "../../src/shared/items.js";
import { highlightedTile } from "../../src/shared/target.js";
import { decodeControl, decodeMining } from "../../src/shared/wire.js";

/** A player standing at (5, 5) on level 1 with stone at (6, 5, 1). */
function miner() {
  const world = field();
  const player = addPlayer(world, "self", { x: 5, y: 5, z: 1 });
  writeTile(world, 6, 5, 1, STONE);
  drainTileChanges(world);
  addStack(inventoryOf(player), "coal", 1);
  return { world, player };
}

test("mining times come from the materials table", () => {
  const seconds = (material: number) => materialInfo(material)?.miningSeconds;
  assertEquals(seconds(STONE), 1);
  assertEquals(seconds(COAL), 1.5);
  assertEquals(seconds(IRON_ORE), 2);
  assertEquals([GOLD_ORE, LAPIS, REDSTONE].map(seconds), [3, 3, 3]);
  assertEquals([DIAMOND, EMERALD].map(seconds), [4.5, 4.5]);
  assertEquals(seconds(OPEN), null);
  assertEquals(seconds(UNKNOWN), null);
  assertEquals(miningTicks(STONE), 1000 / TICK_MS);
  assertEquals(miningTicks(DIAMOND), 4500 / TICK_MS);
  assertEquals(miningTicks(OPEN), null);
});

test("the host rejects mining that is out of reach or not solid", () => {
  const { world } = miner();
  const reason = (x: number, y: number, z: number) => {
    const result = startMining(world, "self", { x, y, z });
    return result.ok ? "ok" : result.reason;
  };
  assertEquals(reason(7, 5, 1), "out of reach");
  assertEquals(reason(4, 5, 1), "nothing to mine");
  assertEquals(reason(5, 5, 1), "aim at a neighboring tile");
  assertEquals(reason(6, 5, 2), "nothing to mine");
  assertEquals(reason(6, 5, 99), "invalid tile");
  assertEquals(reason(6.5, 5, 1), "invalid tile");
  assertEquals(miningActions(world).size, 0);
  assertEquals(startMining(world, "nobody", { x: 6, y: 5, z: 1 }), {
    ok: false,
    reason: "unknown player",
  });
  setHeldItem(world, "self", "coal");
  assertEquals(reason(6, 5, 1), "no pickaxe");
  assertEquals(miningActions(world).size, 0);
  setHeldItem(world, "self", "pickaxe");
  assertEquals(reason(6, 5, 1), "ok");
  assertEquals(miningActions(world).size, 1);
});

test("mining works on another level and needs sight (ADR 0009)", () => {
  const { world } = miner();
  // Dig down: the tile one level below, diagonal to the dwarf, with open air
  // on its own level above.
  writeTile(world, 6, 5, 0, STONE);
  const seen = () => true;
  assertEquals(startMining(world, "self", { x: 6, y: 5, z: 0 }, seen), {
    ok: false,
    reason: "out of reach",
  }, "the tile above it is solid");
  writeTile(world, 6, 5, 1, OPEN);
  const result = startMining(world, "self", { x: 6, y: 5, z: 0 }, seen);
  assert(result.ok, "a tile one level down");
  cancelMining(world, "self");
  // Never the floor under the dwarf.
  assertEquals(startMining(world, "self", { x: 5, y: 5, z: 0 }, seen), {
    ok: false,
    reason: "out of reach",
  });
  // Up: the tile above the dwarf's neighbor, with headroom.
  writeTile(world, 6, 5, 2, STONE);
  assert(startMining(world, "self", { x: 6, y: 5, z: 2 }, seen).ok, "up");
  cancelMining(world, "self");
  // A tile the dwarf does not see is refused, and mining stops when it leaves sight.
  writeTile(world, 6, 5, 1, STONE);
  assertEquals(startMining(world, "self", { x: 6, y: 5, z: 1 }, () => false), {
    ok: false,
    reason: "out of reach",
  });
  let visible = true;
  assert(startMining(world, "self", { x: 6, y: 5, z: 1 }, () => visible).ok);
  const action = miningActions(world).get("self")!;
  assertEquals(miningCancelReason(world, action, () => visible), null);
  visible = false;
  assertEquals(
    miningCancelReason(world, action, () => visible),
    "out of reach",
  );
  stepMining(world, () => () => visible);
  assertEquals(miningActions(world).size, 0);
});

test("an unknown tile cannot be mined", () => {
  const { world } = miner();
  writeTile(world, 6, 5, 1, UNKNOWN);
  const result = startMining(world, "self", { x: 6, y: 5, z: 1 });
  assertEquals(result, { ok: false, reason: "nothing to mine" });
});

test("a finished action turns the tile to air and queues one change", () => {
  const { world } = miner();
  assert(startMining(world, "self", { x: 6, y: 5, z: 1 }).ok);
  const ticks = miningTicks(STONE)!;
  for (let i = 0; i < ticks - 1; i++) {
    advanceTicks(world);
    assertEquals(stepMining(world), []);
  }
  assertEquals(readTile(world, 6, 5, 1), STONE);
  advanceTicks(world);
  const finished = stepMining(world);
  assertEquals(finished.length, 1);
  assertEquals(finished[0].material, STONE);
  assertEquals(finished[0].tile, { x: 6, y: 5, z: 1 });
  assertEquals(readTile(world, 6, 5, 1), OPEN);
  assertEquals(drainTileChanges(world), [
    { x: 6, y: 5, z: 1, material: OPEN },
  ]);
  assertEquals(miningActions(world).size, 0);
});

test("each ore takes its own time", () => {
  for (
    const [material, seconds] of [
      [COAL, 1.5],
      [IRON_ORE, 2],
      [GOLD_ORE, 3],
      [DIAMOND, 4.5],
    ]
  ) {
    const { world } = miner();
    writeTile(world, 6, 5, 1, material);
    assert(startMining(world, "self", { x: 6, y: 5, z: 1 }).ok);
    advanceTicks(world, seconds * 1000 / TICK_MS - 1);
    assertEquals(stepMining(world), []);
    advanceTicks(world);
    assertEquals(stepMining(world).length, 1, `material ${material}`);
  }
});

test("moving keeps the action while the target stays adjacent", () => {
  const { world, player } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  player.y = 6.2; // still next to (6, 5) diagonally
  assertEquals(
    miningCancelReason(world, miningActions(world).get("self")!),
    null,
  );
  advanceTicks(world, 5);
  stepMining(world);
  assertEquals(miningActions(world).size, 1);
  player.x = 6;
  player.y = 6; // directly below the target
  advanceTicks(world);
  stepMining(world);
  assertEquals(miningActions(world).size, 1);
});

test("moving out of reach cancels", () => {
  const { world, player } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  player.x = 3;
  advanceTicks(world);
  stepMining(world);
  assertEquals(miningActions(world).size, 0);
  assertEquals(readTile(world, 6, 5, 1), STONE);
  // Two levels away cancels as well; one level away keeps the target in reach.
  const other = miner();
  startMining(other.world, "self", { x: 6, y: 5, z: 1 });
  other.player.z = 3;
  stepMining(other.world);
  assertEquals(miningActions(other.world).size, 0);
});

test("a changed held item cancels", () => {
  const { world, player } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  // Set the field directly: `setHeldItem` would cancel the action itself.
  (player as { held?: string }).held = "coal";
  assertEquals(
    miningCancelReason(world, miningActions(world).get("self")!),
    "held item changed",
  );
  stepMining(world);
  assertEquals(miningActions(world).size, 0);
});

test("aiming elsewhere cancels through cancelMining", () => {
  const { world } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  assert(cancelMining(world, "self"));
  assert(!cancelMining(world, "self"));
  advanceTicks(world, 40);
  assertEquals(stepMining(world), []);
  assertEquals(readTile(world, 6, 5, 1), STONE);
});

test("a new target replaces the old one and the same target keeps its progress", () => {
  const { world } = miner();
  writeTile(world, 6, 6, 1, COAL);
  const first = startMining(world, "self", { x: 6, y: 5, z: 1 });
  advanceTicks(world, 5);
  const again = startMining(world, "self", { x: 6, y: 5, z: 1 });
  assert(first.ok && again.ok && first.action === again.action);
  const second = startMining(world, "self", { x: 6, y: 6, z: 1 });
  assert(second.ok);
  assertEquals(second.action.startTick, 5);
  assertEquals(miningActions(world).size, 1);
});

test("two players mining one tile: the first to finish wins, the other stops", () => {
  const { world } = miner();
  addPlayer(world, "guest", { x: 6, y: 4, z: 1 });
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  advanceTicks(world, 4);
  startMining(world, "guest", { x: 6, y: 5, z: 1 });
  advanceTicks(world, miningTicks(STONE)! - 4);
  const finished = stepMining(world);
  assertEquals(finished.map((item) => item.playerId), ["self"]);
  advanceTicks(world);
  assertEquals(stepMining(world), []);
  assertEquals(miningActions(world).size, 0);
});

test("a player who leaves stops mining", () => {
  const { world } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  delete world.players.self;
  stepMining(world);
  assertEquals(miningActions(world).size, 0);
});

test("paused cracks lose one stage every five seconds, including the first crack", () => {
  const { world } = miner();
  const tile = { x: 6, y: 5, z: 1 };
  assert(startMining(world, "self", tile).ok);
  advanceTicks(world, 6);
  assert(cancelMining(world, "self"));
  const stage = () => {
    const [entry] = miningEntries(world);
    if (!entry) return -1;
    assert(entry.paused);
    return decalFrame(entry.elapsedMs / entry.totalMs);
  };
  assertEquals(stage(), 3);
  advanceTicks(world, 99);
  stepMining(world);
  assertEquals(stage(), 3);
  advanceTicks(world);
  stepMining(world);
  assertEquals(stage(), 2);
  advanceTicks(world, 200);
  stepMining(world);
  assertEquals(stage(), 0);
  advanceTicks(world, 100);
  stepMining(world);
  assertEquals(stage(), -1);
  assertEquals(readTile(world, tile.x, tile.y, tile.z), STONE);
});

test("another miner resumes tile damage after decay, and breaking clears it", () => {
  const { world } = miner();
  const tile = { x: 6, y: 5, z: 1 };
  assert(startMining(world, "self", tile).ok);
  advanceTicks(world, 9);
  assert(cancelMining(world, "self"));
  advanceTicks(world, 100);
  addPlayer(world, "guest", { x: 6, y: 4, z: 1 });
  assert(startMining(world, "guest", tile).ok);
  assertEquals(
    miningEntries(world).find((entry) => !entry.paused)?.elapsedMs,
    350,
  );
  advanceTicks(world, 12);
  assertEquals(stepMining(world), []);
  advanceTicks(world);
  assertEquals(stepMining(world).map((entry) => entry.playerId), ["guest"]);
  assertEquals(miningEntries(world), []);
  assertEquals(readTile(world, tile.x, tile.y, tile.z), OPEN);
});

test("entries report elapsed and total time and drive the decal frames", () => {
  const { world } = miner();
  startMining(world, "self", { x: 6, y: 5, z: 1 });
  advanceTicks(world, 4);
  assertEquals(miningEntries(world), [
    {
      id: "self",
      x: 6,
      y: 5,
      z: 1,
      startTick: world.tick - 4,
      elapsedMs: 200,
      totalMs: 1000,
    },
  ]);
  assertEquals(
    [0, 0.09, 0.1, 0.5, 0.89, 0.9, 1].map(decalFrame),
    [0, 0, 1, 5, 8, 9, 9],
  );
});

test("the highlight is the aimed neighbor, or the entity's own tile with no aim", () => {
  const { world, player } = miner();
  assertEquals(highlightedTile(player, { x: 1, y: 0 }, 1, world), {
    x: 6,
    y: 5,
    z: 1,
  });
  assertEquals(highlightedTile(player, { x: 0, y: 0 }, 1, world), {
    x: 5,
    y: 5,
    z: 1,
  });
  assertEquals(highlightedTile(player, { x: 0, y: 0 }, 2, world), {
    x: 5,
    y: 5,
    z: 2,
  });
  assertEquals(highlightedTile(player, { x: 0, y: 0 }, 5, world), null);
  // Mining the own tile fails: the entity stands in air.
  assertEquals(startMining(world, "self", { x: 5, y: 5, z: 1 }), {
    ok: false,
    reason: "aim at a neighboring tile",
  });
});

test("mine messages are validated", () => {
  assert(decodeControl({ type: "mine", x: 6, y: 5, z: 1 }));
  assert(decodeControl({ type: "mine-cancel" }));
  for (
    const bad of [
      { type: "mine", x: 6.5, y: 5, z: 1 },
      { type: "mine", x: "6", y: 5, z: 1 },
      { type: "mine", x: 6, y: 5, z: 8 },
      { type: "mine", x: 6, y: 5, z: -1 },
      { type: "mine", x: 6, y: 5 },
      { type: "mine", x: 1e12, y: 5, z: 1 },
    ]
  ) assertEquals(decodeControl(bad), null, JSON.stringify(bad));
});

test("mining messages from the host are validated", () => {
  const entry = {
    id: "self",
    x: 6,
    y: 5,
    z: 1,
    elapsedMs: 200,
    startTick: 12,
    totalMs: 1000,
  };
  assertEquals(decodeMining({ type: "mining", entries: [entry] }), [entry]);
  const paused = { ...entry, paused: true as const };
  assertEquals(decodeMining({ type: "mining", entries: [paused] }), [paused]);
  assertEquals(decodeMining({ type: "mining", entries: [] }), []);
  for (
    const bad of [
      { type: "mining" },
      { type: "mining", entries: [{ ...entry, totalMs: 0 }] },
      { type: "mining", entries: [{ ...entry, paused: "true" }] },
      { type: "mining", entries: [{ ...entry, startTick: -1 }] },
      { type: "mining", entries: [{ ...entry, id: "" }] },
      { type: "mining", entries: [{ ...entry, z: 9 }] },
    ]
  ) assertEquals(decodeMining(bad), null, JSON.stringify(bad));
});
