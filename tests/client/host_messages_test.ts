import { test } from "bun:test";
import { assertEquals, assertExists } from "@std/assert";
import {
  guestActionNeedsSnapshot,
  type HostPeer,
  routeGuestControl,
} from "../../src/client/host-messages.js";
import { decodeControl } from "../../src/shared/control-wire.js";

function guestRoute() {
  const calls: unknown[] = [];
  const peer: HostPeer = {
    lastSequence: 5,
    mode: "entity",
    reply: (packet) => calls.push(["reply", packet]),
    resync: () => calls.push("resync"),
    setInput: (...values) => calls.push(["input", ...values]),
    queueMove: (move) => calls.push(["move", move]),
    cancelMoves: (sequence) => calls.push(["cancel", sequence]),
    setMode: (mode) => calls.push(["mode", mode]),
    publishToPeer: () => calls.push("publish-to-peer"),
    publish: () => calls.push("publish"),
    enqueueAction: (message) => calls.push(["enqueue", message]),
  };
  return {
    calls,
    send(message: Record<string, unknown>) {
      const validated = decodeControl(message);
      assertExists(validated);
      routeGuestControl(peer, validated);
    },
  };
}
test("validated world actions enter the simulation queue exactly once", () => {
  const route = guestRoute();
  const actions = [
    { type: "pickup", x: 3, y: 4, z: 1, kind: "coal" },
    { type: "hold", kind: "stone" },
    { type: "talk", npc: "ulgar", choice: "buys" },
    { type: "message", text: "hello" },
    { type: "sword-release", octant: 1 },
  ];
  for (const action of actions) route.send(action);
  assertEquals(route.calls, actions.map((action) => ["enqueue", action]));
});
test("connection controls maintain sequence, view and publication without world action dispatch", () => {
  const route = guestRoute();
  for (const sequence of [4, 5]) {
    route.send({ type: "input", dx: 0, dy: 1, sequence, sprint: true });
    route.send({ type: "cancel", sequence });
  }
  route.send({ type: "move", dx: 1, dy: 0, sequence: 6 });
  route.send({ type: "mode", mode: "entity" });
  route.send({ type: "mode", mode: "master" });
  route.send({ type: "ping", id: "ping1" });
  route.send({ type: "pong", id: "ping1" });
  route.send({ type: "resync" });
  assertEquals(route.calls, [
    ["input", 0, 1, 5, true],
    ["cancel", 5],
    ["move", { dx: 1, dy: 0, sequence: 6 }],
    "publish-to-peer",
    ["mode", "master"],
    "publish-to-peer",
    ["reply", { type: "pong", id: "ping1" }],
    "publish",
    "resync",
  ]);
});

test("only an accepted sword release publishes facing to the room", () => {
  assertEquals(guestActionNeedsSnapshot("sword-release", false), false);
  assertEquals(guestActionNeedsSnapshot("sword-release", true), true);
  for (const accepted of [true, false]) {
    for (const type of ["sword-aim", "sword-prepare", "sword-cancel"]) {
      assertEquals(guestActionNeedsSnapshot(type, accepted), false);
    }
    assertEquals(guestActionNeedsSnapshot("pickup", accepted), true);
  }
});
