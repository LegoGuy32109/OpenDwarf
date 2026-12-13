import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { createActionConfirmer } from "../../src/client/action-confirmation.js";
import { addPlayer } from "../../src/shared/world.js";
import { createFixtureWorld } from "../../src/shared/world-builder.js";
import type { ActionResult } from "../../src/shared/action-wire.js";

test("only accepted pickup and place actions confirm, using the action tile", () => {
  const world = createFixtureWorld();
  const player = addPlayer(world, "guest", { x: 3.2, y: 4.8, z: 1 });
  const sent: ActionResult[] = [];
  const confirm = createActionConfirmer({
    attempt: () => "current",
    player: () => player,
    reply: (packet) => sent.push(packet),
  });
  for (const action of ["pickup", "place"]) {
    const message = { type: action, x: 6, y: 7, z: 2 };
    confirm(message, { ok: false, reason: "refused" });
    confirm(message, { ok: "true" });
    confirm(message, { ok: true });
  }
  assertEquals(sent, [
    {
      type: "action-result",
      attempt: "current",
      action: "pickup",
      x: 6,
      y: 7,
      z: 2,
    },
    {
      type: "action-result",
      attempt: "current",
      action: "place",
      x: 6,
      y: 7,
      z: 2,
    },
  ]);
  confirm({ type: "mine", x: 6, y: 7, z: 2 }, { ok: true });
  assertEquals(sent.length, 2);
});

test("a pending simulation result cannot confirm to a replacement connection", () => {
  const world = createFixtureWorld();
  let player = addPlayer(world, "guest", { x: 3, y: 5, z: 1 }) as
    | ReturnType<typeof addPlayer>
    | undefined;
  let attempt = "old";
  const sent: ActionResult[] = [];
  const confirm = createActionConfirmer({
    attempt: () => attempt,
    player: () => player,
    reply: (packet) => sent.push(packet),
  });
  const requestAttempt = attempt;
  const message = { type: "pickup", x: 4, y: 5, z: 1 };
  const pendingResult = () => confirm(message, { ok: true }, requestAttempt);
  attempt = "new";
  pendingResult();
  assertEquals(sent, []);
  confirm(message, { ok: true }, attempt);
  assertEquals(sent.length, 1);
  assertEquals(sent[0].attempt, "new");
  player = undefined;
  confirm(message, { ok: true });
  assertEquals(sent.length, 1);
});

test("a spoken sale confirms as a sale only when the host accepted it", () => {
  const world = createFixtureWorld();
  const player = addPlayer(world, "guest", { x: 3.2, y: 4.8, z: 1 });
  const sent: ActionResult[] = [];
  const confirm = createActionConfirmer({
    attempt: () => "current",
    player: () => player,
    reply: (packet) => sent.push(packet),
  });
  const message = { type: "talk", npc: "npc-ulgar", choice: "sale" };
  // A refused request, a refused outcome (nothing to sell), and a spoken
  // question carry no sale line, so none confirms.
  confirm(message, { ok: false, reason: "too far to talk" });
  confirm(message, { ok: true });
  confirm({ ...message, choice: "buys" }, { ok: true });
  assertEquals(sent, []);
  confirm(message, { ok: true, line: "Sold coal ×3 for 3 coins" });
  assertEquals(sent, [{
    type: "action-result",
    attempt: "current",
    action: "sell",
    x: 3,
    y: 5,
    z: 1,
  }]);
});
