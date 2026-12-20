import { expect, test } from "bun:test";
import { containers } from "../../src/shared/containers.js";
import {
  addStack,
  inventoryOf,
  MAX_STACK_COUNT,
} from "../../src/shared/items.js";
import { heldItem } from "../../src/shared/mining.js";
import {
  CRIT_STUN_TICKS,
  DEATH_FADE_TICKS,
  ENCOUNTER_HEALTH,
  ENEMY_PUNCH,
  MELEE_WEAPONS,
  MONSTER_HEALTH,
  startEnemySwing,
  SWING_ANIMATION_TICKS,
  swingEntries,
  swingRecoveryStart,
} from "../../src/shared/melee.js";
import { decodeSwings } from "../../src/shared/combat-wire.js";
import { ENCOUNTER_ROOMS } from "../../src/shared/encounter-rooms.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { drainSounds } from "../../src/shared/sound.js";
import { STONE, writeTile } from "../../src/shared/terrain.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";

function encounter(combatAudio = false) {
  const sim = createSimulation(authoredRecipe(16), {
    combat: true,
    combatAudio,
  });
  const player = sim.join("dwarf");
  const zombie = sim.world.players["monster-zombie"];
  const skeleton = sim.world.players["monster-skeleton"];
  return { sim, player, zombie, skeleton };
}

test("hotbar selection uses one ten-tick timer and inventory stays in the bag", () => {
  const { sim, player } = encounter();
  expect(heldItem(player)).toBe("pickaxe");
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks();
  expect(player.hotbar?.pending?.readyTick).toBe(sim.world.tick + 10);
  let denied: unknown;
  sim.enqueue(
    player.id,
    { type: "sword-prepare" },
    (result) => denied = result.ok,
  );
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.enqueue(player.id, { type: "hotbar-select", slot: 2 });
  sim.advanceTicks(9);
  expect(denied).toBe(false);
  expect(heldItem(player)).toBe("pickaxe");
  sim.advanceTicks();
  expect(heldItem(player)).toBe("stone sword");
  sim.enqueue(player.id, { type: "hotbar-assign", slot: 2, kind: "pickaxe" });
  sim.advanceTicks();
  expect(player.hotbar?.slots).toEqual(["stone sword", "pickaxe", "pickaxe"]);
  expect(heldItem(player)).toBe("stone sword");
  expect(inventoryOf(player).filter((stack) => stack.kind === "pickaxe"))
    .toEqual([
      { kind: "pickaxe", count: 1 },
    ]);
});

test("a manual sword cleaves two bodies in its arc and auto-attacks while stationary", () => {
  const { sim, player, zombie, skeleton } = encounter();
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  sim.enqueue(player.id, { type: "sword-prepare" });
  Object.assign(zombie, { x: 7.8, y: 7.28 });
  Object.assign(skeleton, { x: 7.8, y: 6.72 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(swingEntries(sim.world)).toEqual([]);
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(zombie.health).toBe(2);
  expect(skeleton.health).toBe(1);
  expect(player.facing).toEqual({ x: 1, y: 0 });
  sim.advanceTicks(2 * (SWING_ANIMATION_TICKS + 25));
  expect(sim.world.players[zombie.id]).toBeUndefined();
  expect(sim.world.players[skeleton.id]).toBeUndefined();
});

test("melee respects walls, facing, and friendly players", () => {
  const { sim, player, zombie, skeleton } = encounter(true);
  const friend = sim.join("friend");
  Object.assign(player, { x: 7.4, y: 7 });
  Object.assign(zombie, { x: 8.28, y: 7 });
  Object.assign(skeleton, { x: 6.45, y: 7 });
  Object.assign(friend, { x: 7.8, y: 7.24 });
  writeTile(sim.world, 8, 7, 1, STONE);
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(10);
  player.facing = { x: 1, y: 0 };
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: null });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(swingEntries(sim.world)[0]?.octant).toBe(0);
  expect(zombie.health).toBe(3);
  expect(skeleton.health).toBe(2);
  expect(friend.hitTick).toBeUndefined();
  expect(player.attackHitTick).toBeUndefined();
  expect(drainSounds(sim.world).some((event) => event.tags[0] === "sword-hit"))
    .toBe(false);
});

test("action presses are discarded through the full recovery even after changing items", () => {
  const { sim, player } = encounter();
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks();
  const swing = swingEntries(sim.world)[0];
  const end = swingRecoveryStart(swing);
  sim.enqueue(player.id, { type: "hotbar-select", slot: 1 });
  const recoveryTicks = MELEE_WEAPONS["stone sword"].recovery;
  sim.advanceTicks(end + recoveryTicks - sim.world.tick - 2);
  expect(heldItem(player)).toBe("pickaxe");
  writeTile(sim.world, 8, 7, 1, STONE);
  const mine = { type: "mine-hold", x: 8, y: 7, z: 1 };
  const results: unknown[] = [];
  const record = (result: Record<string, unknown>) => results.push(result.ok);
  sim.enqueue(player.id, mine, record);
  sim.advanceTicks();
  expect(swingEntries(sim.world)[0]).toEqual(swing);
  sim.enqueue(player.id, mine, record);
  sim.advanceTicks();
  expect(results).toEqual([false, true]);
  expect(swingEntries(sim.world)).toEqual([]);
});

test("spawn-room dummy takes repeated automatic hits and flashes without losing health", () => {
  const sim = createSimulation(roomRecipe(), { combat: true, caveMobs: true });
  const player = sim.join("dwarf");
  const dummy = sim.world.players["training-dummy"];
  const home = { x: 13, y: 17, z: 1 };
  expect(dummy).toMatchObject(home);
  Object.assign(player, { x: 14, y: 17 });
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(25);
  const firstHit = dummy.hitTick ?? 0;
  expect(firstHit).toBeGreaterThan(0);
  sim.advanceTicks(80);
  expect(dummy.hitTick).toBeGreaterThan(firstHit);
  expect(dummy).toMatchObject(home);
  expect(dummy.health).toBeUndefined();
  expect(sim.world.players[dummy.id]).toBe(dummy);
});

test("an amber crit animates the dummy's stun without knocking it back", () => {
  const sim = createSimulation(roomRecipe(), { combat: true, caveMobs: true });
  const player = sim.join("dwarf");
  const dummy = sim.world.players["training-dummy"];
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  for (let elapsed = 0; elapsed < 11; elapsed++) {
    if (elapsed % 4 === 0) {
      sim.enqueue(player.id, { type: "sword-prepare" });
    }
    sim.advanceTicks();
  }
  Object.assign(player, { x: 14, y: 17 });
  sim.enqueue(player.id, { type: "sword-release", octant: 4 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(player.critTick).toBe(sim.world.tick);
  expect(dummy.hitTick).toBe(sim.world.tick);
  expect(dummy.stunUntil).toBe(sim.world.tick + CRIT_STUN_TICKS);
  expect(dummy).toMatchObject({ x: 13, y: 17, z: 1 });
  expect(dummy.health).toBeUndefined();
});

test("directional aim pauses auto-attacks without charging a manual swing", () => {
  const { sim, player, zombie } = encounter();
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  Object.assign(zombie, { x: player.x + 0.85, y: player.y });
  for (let i = 0; i < 4; i++) {
    sim.enqueue(player.id, { type: "sword-aim", active: true });
    sim.advanceTicks(5);
  }
  expect(swingEntries(sim.world)).toEqual([]);
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks();
  expect(swingEntries(sim.world)).toEqual([]);
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.advanceTicks();
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(zombie.health).toBe(2);
  expect(player.critTick).toBeUndefined();
});

test("auto-attacks resume when directional aim is canceled or its lease expires", () => {
  for (const cancel of [true, false]) {
    const { sim, player, zombie } = encounter();
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
    sim.advanceTicks(11);
    Object.assign(zombie, { x: player.x + 0.85, y: player.y });
    sim.enqueue(player.id, { type: "sword-aim", active: true });
    sim.advanceTicks(3);
    expect(swingEntries(sim.world)).toEqual([]);
    if (cancel) sim.enqueue(player.id, { type: "sword-aim", active: false });
    sim.advanceTicks(cancel ? 2 : 10);
    expect(swingEntries(sim.world)).toHaveLength(1);
  }
});

test("a sword hits the edge of the damage box even when the movement box is out of reach", () => {
  const { sim, player, zombie, skeleton } = encounter();
  const windup = MELEE_WEAPONS["stone sword"].windup;
  sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  Object.assign(zombie, { x: player.x + 1.28, y: player.y });
  Object.assign(skeleton, { x: player.x + 1.34, y: player.y });
  sim.enqueue(player.id, { type: "sword-prepare" });
  sim.enqueue(player.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(windup + 1);
  expect(zombie.health).toBe(2);
  expect(skeleton.health).toBe(2);
});

for (
  const [label, elapsed, damage] of [
    ["before amber", 10, 1],
    ["as amber starts", 11, 2],
    ["as amber ends", 14, 2],
    ["after amber ends", 15, 1],
  ] as const
) {
  test(`a manual release ${label} deals ${damage} damage`, () => {
    const { sim, player, zombie } = encounter(true);
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
    sim.advanceTicks(11);
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.advanceTicks();
    Object.assign(zombie, { x: player.x + 0.85, y: player.y });
    for (let tick = 1; tick < elapsed; tick++) {
      if (tick % 4 === 0) sim.enqueue(player.id, { type: "sword-prepare" });
      sim.advanceTicks();
    }
    sim.enqueue(player.id, { type: "sword-release", octant: 0 });
    sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
    expect(zombie.health).toBe(MONSTER_HEALTH.zombie - damage);
    expect(player.attackHitTick).toBe(sim.world.tick);
    expect(player.critTick).toBe(damage === 2 ? sim.world.tick : undefined);
    expect(zombie.stunUntil)
      .toBe(damage === 2 ? sim.world.tick + CRIT_STUN_TICKS : undefined);
    const received = decodeSwings(
      JSON.parse(JSON.stringify(swingEntries(sim.world))),
    );
    expect(received?.find((swing) => swing.id === player.id)?.timed)
      .toBe(damage === 2 ? true : undefined);
    const impacts = drainSounds(sim.world).filter((event) =>
      event.source === player.id && event.tags[0] === "sword-hit"
    );
    expect(impacts.map((event) => event.tags))
      .toEqual([damage === 2 ? ["sword-hit", "timed"] : ["sword-hit"]]);
  });
}

function critAgainstPlayer({ wall = false, health = ENCOUNTER_HEALTH } = {}) {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
  });
  const attacker = sim.join("attacker");
  const target = sim.join("target");
  sim.enqueue(attacker.id, { type: "hotbar-select", slot: 0 });
  sim.advanceTicks(11);
  Object.assign(attacker, { x: 16, y: 16 });
  Object.assign(target, { x: 16.8, y: 16, health });
  if (wall) writeTile(sim.world, 18, 16, 1, STONE);
  for (let tick = 0; tick <= 10; tick++) {
    if (tick % 4 === 0) sim.enqueue(attacker.id, { type: "sword-prepare" });
    sim.advanceTicks();
  }
  sim.enqueue(attacker.id, { type: "sword-release", octant: 0 });
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  return { sim, target };
}

for (const wall of [false, true]) {
  test(`a crit stops player movement for 750 ms after knockback ${wall ? "into a wall" : "in the open"}`, () => {
    const { sim, target } = critAgainstPlayer({ wall });
    expect(target.health).toBe(ENCOUNTER_HEALTH - 2);
    expect(target.stunUntil).toBe(sim.world.tick + 15);
    if (wall) {
      expect(target.x).toBeGreaterThan(17.2);
      expect(target.x).toBeLessThanOrEqual(17.25);
    } else expect(target.x).toBeCloseTo(17.3);
    const stoppedX = target.x;
    sim.input(target.id, { x: -1, y: 0 });
    sim.advanceTicks(CRIT_STUN_TICKS - 1);
    expect(target.x).toBe(stoppedX);
    sim.advanceTicks();
    expect(target.x).toBeLessThan(stoppedX);
  });
}

test("a lethal crit pushes the target before it fades at the landing spot", () => {
  const { sim, target } = critAgainstPlayer({ health: 2 });
  expect(target.health).toBe(0);
  expect(target.x).toBeCloseTo(17.3);
  const landingX = target.x;
  sim.input(target.id, { x: -1, y: 0 });
  sim.advanceTicks(DEATH_FADE_TICKS - 1);
  expect(target.health).toBe(0);
  expect(target.x).toBe(landingX);
});

function chamber(species: "skeleton" | "zombie") {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
  });
  const player = sim.join("dwarf");
  const enemy = sim.world.players[`monster-${species}`];
  return { sim, player, enemy };
}

test("enemy fists cannot reach a target at sword distance", () => {
  const { sim, player, enemy } = chamber("skeleton");
  Object.assign(player, { x: enemy.x + 1.2, y: enemy.y });
  expect(startEnemySwing(sim.world, enemy, player)).toBe(false);
  expect(swingEntries(sim.world)).toEqual([]);
  player.x = enemy.x + 0.9;
  expect(startEnemySwing(sim.world, enemy, player)).toBe(true);
  expect(swingEntries(sim.world)[0].kind).toBe(ENEMY_PUNCH);
});

for (const species of ["skeleton", "zombie"] as const) {
  test(`${species} keeps pursuing through a swing and recovery without turning the active arc`, () => {
    const { sim, player, enemy } = chamber(species);
    const homeX = enemy.x, homeY = enemy.y;
    Object.assign(player, { x: homeX + 0.92, y: homeY });
    sim.advanceTicks(4);
    const swing = swingEntries(sim.world).find((entry) =>
      entry.id === enemy.id
    );
    if (!swing) throw new Error(`${species} did not start a swing`);
    expect(swing.octant).toBe(0);
    const beforeHitX = enemy.x;
    const hitTick = swing.startTick + MELEE_WEAPONS[swing.kind].windup;
    sim.input(player.id, { x: 1, y: 0 });
    sim.advanceTicks(hitTick - sim.world.tick);
    expect(enemy.x).toBeGreaterThan(beforeHitX);
    expect(player.health).toBe(ENCOUNTER_HEALTH - 1);

    const hitX = enemy.x;
    sim.input(player.id, { x: 0, y: -1 });
    sim.advanceTicks(swingRecoveryStart(swing) - sim.world.tick + 5);
    expect(enemy.x).toBeGreaterThan(hitX);
    expect(enemy.y).toBeLessThan(homeY);
    expect(enemy.facing?.y).toBe(-1);
    expect(swingEntries(sim.world)).toContainEqual(swing);
    expect(player.health).toBe(ENCOUNTER_HEALTH - 1);
  });
}

test("walking back at the edge of reach makes the skeleton miss", () => {
  const { sim, player, enemy } = chamber("skeleton");
  Object.assign(player, { x: enemy.x + 1.02, y: enemy.y });
  sim.advanceTicks(4);
  const swing = swingEntries(sim.world).find((entry) => entry.id === enemy.id);
  if (!swing) throw new Error("Skeleton did not start a swing");
  const startingGap = player.x - enemy.x;
  sim.input(player.id, { x: 1, y: 0 });
  sim.advanceTicks(
    swing.startTick + MELEE_WEAPONS[swing.kind].windup - sim.world.tick,
  );
  expect(player.health).toBe(ENCOUNTER_HEALTH);
  expect(player.x - enemy.x).toBeGreaterThan(startingGap);
});

test("a sprint retreat makes the moving skeleton miss, and a later lethal swing respawns the dwarf", () => {
  const { sim, player, enemy } = chamber("skeleton");
  Object.assign(player, { x: enemy.x + 1.0, y: enemy.y });
  sim.advanceTicks(4);
  const swing = swingEntries(sim.world).find((entry) => entry.id === enemy.id);
  if (!swing) throw new Error("Skeleton did not start a swing");
  const before = enemy.x;
  sim.input(player.id, { x: 1, y: 0 }, true);
  sim.advanceTicks(
    swing.startTick + MELEE_WEAPONS[swing.kind].windup - sim.world.tick,
  );
  expect(enemy.x).toBeGreaterThan(before);
  expect(player.health).toBe(ENCOUNTER_HEALTH);

  // A stationary target in reach gets hit on the next committed strike.
  sim.input(player.id, { x: 0, y: 0 });
  Object.assign(player, { x: enemy.x + 0.75, y: enemy.y, health: 1 });
  sim.advanceTicks(30 + DEATH_FADE_TICKS);
  expect(player.x).toBeLessThan(20);
  expect(player.health).toBe(ENCOUNTER_HEALTH);
});

test("PvP needs manual swings and simultaneous lethal strikes count for both players", () => {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
  });
  const east = sim.join("east");
  const west = sim.join("west");
  Object.assign(east, { x: 16.8, y: 16, health: 1 });
  Object.assign(west, { x: 16, y: 16, health: 1 });
  addStack(inventoryOf(east), "coin", 17);
  addStack(inventoryOf(east), "coal", 6);
  for (const player of [east, west]) {
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
  }
  sim.advanceTicks(25);
  expect(swingEntries(sim.world)).toEqual([]);
  for (const [player, octant] of [[east, 4], [west, 0]] as const) {
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.enqueue(player.id, { type: "sword-release", octant });
  }
  sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
  expect(east.health).toBe(0);
  expect(west.health).toBe(0);
  expect(east.hitTick).toBe(sim.world.tick);
  expect(west.hitTick).toBe(sim.world.tick);
  expect(swingEntries(sim.world)).toEqual([]);
  const bodies = [...containers(sim.world)];
  expect(bodies).toHaveLength(2);
  const loot = bodies.find(({ stacks }) =>
    stacks.some(({ kind }) => kind === "coin")
  )!;
  expect(loot.stacks).toEqual([
    { kind: "pickaxe", count: 1 },
    { kind: "stone sword", count: 1 },
    { kind: "coin", count: 17 },
    { kind: "coal", count: 6 },
  ]);
  expect(inventoryOf(east)).toEqual([]);
  sim.input(east.id, { x: 1, y: 0 });
  sim.advanceTicks(DEATH_FADE_TICKS - 1);
  expect(east).toMatchObject({ health: 0, x: 16.8, y: 16 });
  sim.advanceTicks();
  expect(east.health).toBe(ENCOUNTER_HEALTH);
  expect(west.health).toBe(ENCOUNTER_HEALTH);
  expect(east.x).not.toBe(16.8);
  expect(inventoryOf(east)).toEqual([
    { kind: "pickaxe", count: 1 },
    { kind: "stone sword", count: 1 },
  ]);
  expect(sim.join(east.id)).toBe(east);
  expect(inventoryOf(east)).toHaveLength(2);

  const full = sim.join("full");
  const late = sim.join("late");
  for (const actor of [full, late]) {
    Object.assign(actor, { x: loot.x, y: loot.y + 1, z: loot.z });
  }
  addStack(inventoryOf(full), "coin", MAX_STACK_COUNT);
  const results: unknown[] = [];
  for (const actor of [full, late, east]) {
    sim.enqueue(actor.id, {
      type: "pickup",
      x: loot.x,
      y: loot.y,
      z: loot.z,
      source: loot.id,
      kind: "coin",
      count: 17,
    }, (result) => results.push(result.ok));
  }
  sim.advanceTicks();
  expect(results).toEqual([false, true, false]);
  expect(inventoryOf(late).find(({ kind }) => kind === "coin")?.count).toBe(17);
  expect(loot.stacks.some(({ kind }) => kind === "coin")).toBe(false);
  Object.assign(east, {
    x: loot.x,
    y: loot.y,
    z: loot.z,
    health: 0,
    hitTick: sim.world.tick + 1,
  });
  sim.advanceTicks();
  expect(
    [...containers(sim.world)].filter(({ x, y, z }) =>
      x === loot.x && y === loot.y && z === loot.z
    ).map(({ id }) => id),
  ).toHaveLength(2);
  sim.leave(east.id);
  expect([...containers(sim.world)].some(({ id }) => id === loot.id)).toBe(
    true,
  );
});

for (const species of ["skeleton", "zombie"] as const) {
  test(`${species} respawns at full health when its home is clear`, () => {
    const sim = createSimulation(roomRecipe(1, { encounters: true }), {
      combat: true,
      encounters: true,
    });
    const player = sim.join("dwarf");
    const id = `monster-${species}`;
    const enemy = sim.world.players[id];
    const home = ENCOUNTER_ROOMS[species];
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
    sim.advanceTicks(11);
    Object.assign(player, { x: home.x - 0.75, y: home.y });
    enemy.health = 1;
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.enqueue(player.id, { type: "sword-release", octant: 0 });
    sim.advanceTicks(1 + MELEE_WEAPONS["stone sword"].windup);
    expect(enemy.health).toBe(0);
    expect(enemy.x).toBeLessThan(home.x);
    const landingX = enemy.x;
    Object.assign(player, { x: home.x, y: home.y });
    sim.advanceTicks(DEATH_FADE_TICKS - 1);
    expect(sim.world.players[id]).toMatchObject({
      health: 0,
      x: landingX,
      y: home.y,
    });
    sim.advanceTicks();
    expect(sim.world.players[id]).toBeUndefined();
    sim.advanceTicks(35 - DEATH_FADE_TICKS);
    expect(sim.world.players[id]).toBeUndefined();
    Object.assign(player, { x: 17, y: 17 });
    sim.advanceTicks();
    expect(sim.world.players[id]).toMatchObject({
      x: home.x,
      y: home.y,
      health: MONSTER_HEALTH[species],
    });
    expect(swingEntries(sim.world).some((swing) => swing.id === id)).toBe(
      false,
    );
  });
}
