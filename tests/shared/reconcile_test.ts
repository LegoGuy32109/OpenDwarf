import { test } from "bun:test";
import { createAuthoredWorld } from "../../src/shared/authored-terrain.js";
import { assertEquals } from "@std/assert";
import { mergeSnapshot } from "../../src/shared/reconcile.js";
import { enableLocomotion } from "../../src/shared/locomotion.js";
import {
  addPlayer,
  advanceTicks,
  renderPosition,
  startMove,
} from "../../src/shared/world.js";

function reconciliationPair(x: number) {
  const local = createAuthoredWorld();
  const snapshot = createAuthoredWorld();
  for (const world of [local, snapshot]) {
    addPlayer(world, "admin", { x, y: 7, z: 0 });
  }
  return { local, snapshot };
}

test("unacknowledged local movement survives an older host snapshot", () => {
  const { local, snapshot } = reconciliationPair(8);
  assertEquals(startMove(local, "admin", 1, 0, 4).ok, true);
  advanceTicks(local, 5);
  mergeSnapshot(local, snapshot, 3, 4, "admin");
  assertEquals(local.players.admin.move?.sequence, 4);
  assertEquals(renderPosition(local.players.admin, local.tick).x, 8.5);
});

test("confirmed move keeps the client's animation clock", () => {
  const { local, snapshot } = reconciliationPair(8);
  assertEquals(startMove(local, "admin", 1, 0, 4).ok, true);
  advanceTicks(local, 5);
  assertEquals(startMove(snapshot, "admin", 1, 0, 4).ok, true);
  advanceTicks(snapshot, 2);
  const result = mergeSnapshot(local, snapshot, 4, 4, "admin");
  assertEquals(result.corrected, false);
  assertEquals(renderPosition(local.players.admin, local.tick).x, 8.5);
});

test("a completed local step stays put until the host acknowledges it", () => {
  const { local, snapshot } = reconciliationPair(8);
  assertEquals(startMove(local, "admin", 1, 0, 4).ok, true);
  advanceTicks(local, 10);
  assertEquals(local.players.admin.move, null);
  mergeSnapshot(local, snapshot, 3, 4, "admin");
  assertEquals(local.players.admin.x, 9);
});

test("remote move adopts local tick once and ignores repeat snapshots", () => {
  const { local, snapshot } = reconciliationPair(10);
  addPlayer(snapshot, "self", { x: 7, y: 7, z: 0 });
  advanceTicks(local, 100);
  advanceTicks(snapshot, 20);
  assertEquals(startMove(snapshot, "self", 1, 0, 1).ok, true);
  advanceTicks(snapshot, 2);
  mergeSnapshot(local, snapshot, 0, 0, "admin");
  assertEquals(renderPosition(local.players.self, local.tick).x, 7.2);
  advanceTicks(local, 3);
  advanceTicks(snapshot, 1);
  mergeSnapshot(local, snapshot, 0, 0, "admin");
  assertEquals(renderPosition(local.players.self, local.tick).x, 7.5);
});

test("rejected movement produces an authoritative correction", () => {
  const { local, snapshot } = reconciliationPair(8);
  assertEquals(startMove(local, "admin", 1, 0, 4).ok, true);
  advanceTicks(local, 5);
  assertEquals(mergeSnapshot(local, snapshot, 4, 4, "admin").corrected, true);
  assertEquals(local.players.admin.move, null);
  assertEquals(local.players.admin.x, 8);
});

test("a pending move cannot hide a different host path", () => {
  const { local, snapshot } = reconciliationPair(7);
  assertEquals(startMove(local, "admin", 1, 0, 5).ok, true);
  assertEquals(startMove(snapshot, "admin", 0, 1, 4).ok, true);
  const result = mergeSnapshot(local, snapshot, 4, 5, "admin");
  assertEquals(result.corrected, true);
  assertEquals(local.players.admin.move?.target, { x: 7, y: 8, z: 0 });
});

test("more than one unacknowledged step cannot drift away from the host", () => {
  const local = createAuthoredWorld();
  const snapshot = createAuthoredWorld();
  addPlayer(local, "admin", { x: 10, y: 7, z: 0 });
  addPlayer(snapshot, "admin", { x: 8, y: 7, z: 0 });
  const result = mergeSnapshot(local, snapshot, 2, 5, "admin");
  assertEquals(result.corrected, true);
  assertEquals(local.players.admin.x, 8);
});

test("a stopped predicted player settles to the host's exact position", () => {
  const local = createAuthoredWorld();
  const snapshot = createAuthoredWorld();
  enableLocomotion(addPlayer(local, "admin", { x: 8.2, y: 7, z: 0 }));
  enableLocomotion(addPlayer(snapshot, "admin", { x: 8.1, y: 7, z: 0 }));
  assertEquals(mergeSnapshot(local, snapshot, 2, 2, "admin").corrected, true);
  assertEquals(local.players.admin.x, 8.1);
});

test("a defeated guest fades at the host position and snaps to the respawn position", () => {
  const { local, snapshot } = reconciliationPair(8);
  Object.assign(enableLocomotion(local.players.admin), {
    x: 8.2,
    vx: 1,
    health: 1,
  });
  Object.assign(enableLocomotion(snapshot.players.admin), {
    health: 0,
    hitTick: 2,
  });
  assertEquals(mergeSnapshot(local, snapshot, 2, 2, "admin").corrected, true);
  assertEquals(local.players.admin.x, 8);
  assertEquals(local.players.admin.vx, 0);
  snapshot.players.admin = { ...snapshot.players.admin, x: 7.8, health: 6 };
  assertEquals(mergeSnapshot(local, snapshot, 2, 2, "admin").corrected, true);
  assertEquals(local.players.admin.x, 7.8);
});
