import { expect, test } from "bun:test";
import { createBatAI } from "../../src/shared/cave-bats.js";
import {
  enableLocomotion,
  speedTilesPerSecond,
} from "../../src/shared/locomotion.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { drainSounds, recordSound } from "../../src/shared/sound.js";
import { OPEN, STONE, writeTile } from "../../src/shared/terrain.js";
import { addPlayer, advanceTicks } from "../../src/shared/world.js";
import { worldBuilder } from "../../src/shared/world-builder.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";

function passage(aroundCorner: boolean) {
  const { world } = worldBuilder().planar().base(STONE).bounds({
    minX: 32,
    maxX: 47,
    minY: 0,
    maxY: 15,
    minZ: 0,
    maxZ: 7,
  }).build();
  for (let x = 33; x <= 44; x++) writeTile(world, x, 9, 1, OPEN);
  writeTile(world, 41, 9, 1, STONE);
  if (aroundCorner) {
    for (let x = 40; x <= 42; x++) writeTile(world, x, 10, 1, OPEN);
  }
  const bat = enableLocomotion(addPlayer(world, "bat", { x: 40, y: 9, z: 1 }));
  bat.monster = "bat";
  const act = createBatAI(world, bat, () => 0);
  return { world, bat, act };
}

test("bats stay still behind a sealed wall and sprint if sound reaches them around a corner", () => {
  for (const aroundCorner of [false, true]) {
    const { world, bat, act } = passage(aroundCorner);
    advanceTicks(world);
    recordSound(world, {
      x: 42,
      y: 9,
      z: 1,
      source: "dwarf",
      tags: ["step", "run"],
    });
    act();
    expect(drainSounds(world).filter((event) => event.source === "dwarf"))
      .toHaveLength(1);
    let velocity = 0;
    for (let i = 0; i < 7; i++) {
      advanceTicks(world);
      act();
      velocity = Math.max(velocity, Math.hypot(bat.vx ?? 0, bat.vy ?? 0));
    }
    if (aroundCorner) {
      expect(bat.x).toBeLessThan(39.6);
      expect(velocity).toBeCloseTo(speedTilesPerSecond(true) * 2, 1);
    } else {
      expect(velocity).toBe(0);
      expect(bat.x).toBe(40);
    }
  }
});

test("breaking line of sight keeps the bat in flight until the timer ends", () => {
  const { world, bat, act } = passage(true);
  addPlayer(world, "dwarf", { x: 42, y: 9, z: 1 });
  function step() {
    advanceTicks(world);
    act();
  }
  const cues = () =>
    drainSounds(world).filter((event) => event.source === bat.id).map((event) =>
      event.tags[0]
    );
  recordSound(world, {
    x: 42,
    y: 9,
    z: 1,
    source: "dwarf",
    tags: ["step", "run"],
  });
  act();
  for (let i = 0; i < 40; i++) step();
  expect(cues()).toContain("bat-chirp");
  for (let i = 0; i < 125; i++) step();
  expect(bat.vx).toBe(0);
  expect(bat.vy).toBe(0);
  cues();
  const perch = bat.x;
  for (let i = 0; i < 20; i++) step();
  expect(bat.x).toBe(perch);
  expect(cues()).toEqual([]);
});

function flightRoom(layout: "wide" | "corridor" | "cage") {
  const { world } = worldBuilder().planar().base(STONE).bounds({
    minX: 32,
    maxX: 79,
    minY: 0,
    maxY: 15,
    minZ: 0,
    maxZ: 7,
  }).build();
  const yRadius = layout === "wide" ? 5 : layout === "cage" ? 2 : 0;
  for (let y = 9 - yRadius; y <= 9 + yRadius; y++) {
    for (let x = 33; x <= (layout === "wide" ? 75 : 40); x++) {
      writeTile(world, x, y, 1, OPEN);
    }
  }
  addPlayer(world, "dwarf", { x: 34, y: 9, z: 1 });
  const bat = enableLocomotion(addPlayer(world, "bat", { x: 36, y: 9, z: 1 }));
  bat.monster = "bat";
  return { world, bat, act: createBatAI(world, bat, () => 0) };
}

test("exhausted bats make floor footsteps instead of flight sounds", () => {
  const { world, bat, act } = flightRoom("cage");
  let groundSteps = 0;
  let flaps = 0;
  for (let i = 0; i < 900 && !groundSteps; i++) {
    advanceTicks(world);
    if (i % 8 === 0) {
      recordSound(world, {
        x: Math.round(bat.x),
        y: Math.round(bat.y),
        z: bat.z,
        source: "dwarf",
        tags: ["step", "run"],
      });
    }
    act();
    const cues = drainSounds(world)
      .filter((event) => event.source === bat.id)
      .map((event) => event.tags[0]);
    if (cues.includes("bat-flap")) flaps++;
    if (cues.includes("step")) {
      groundSteps++;
      expect(cues).not.toContain("bat-flap");
      expect(cues).not.toContain("bat-takeoff");
      expect(Math.hypot(bat.vx ?? 0, bat.vy ?? 0)).toBeLessThan(0.2);
    }
  }
  expect(flaps).toBeGreaterThan(0);
  expect(groundSteps).toBeGreaterThan(0);
});

test("walking and sprinting footsteps set the same escape distance", () => {
  for (const gait of ["walk", "run"]) {
    const { world, bat, act } = flightRoom("wide");
    recordSound(world, {
      x: 34,
      y: 9,
      z: 1,
      source: "dwarf",
      tags: ["step", gait],
    });
    act();
    for (let i = 0; i < 200; i++) {
      advanceTicks(world);
      act();
    }
    expect(bat.x).toBeCloseTo(58, 0);
    expect(bat.vx).toBe(0);
  }
});

test("a visible bat reverses at the wall and keeps flying longer after louder noise", () => {
  for (const gait of ["walk", "run"]) {
    const { world, bat, act } = flightRoom("corridor");
    recordSound(world, {
      x: 34,
      y: 9,
      z: 1,
      source: "dwarf",
      tags: ["step", gait],
    });
    act();
    let reversed = false;
    for (let i = 0; i < 122; i++) {
      advanceTicks(world);
      act();
      reversed ||= (bat.vx ?? 0) < -1;
    }
    expect(reversed).toBe(true);
    const cues = drainSounds(world).filter((event) => event.source === bat.id);
    expect(cues.filter((event) => event.tags[0] === "bat-chirp").length)
      .toBeGreaterThan(1);
    if (gait === "walk") expect(bat.vx).toBe(0);
    else expect(Math.abs(bat.vx ?? 0)).toBeGreaterThan(0);
    for (let i = 0; i < 45; i++) {
      advanceTicks(world);
      act();
    }
    expect(bat.vx).toBe(0);
  }
});

test.each(["wall", "repeat sound"])(
  "a bat in a cage changes axis on a %s",
  (trigger) => {
    const { world, bat, act } = flightRoom("cage");
    function startle() {
      recordSound(world, {
        x: 34,
        y: 9,
        z: 1,
        source: "dwarf",
        tags: ["step", "run"],
      });
    }
    startle();
    act();
    for (let i = 1; i <= 11; i++) {
      advanceTicks(world);
      if (i === 11 && trigger === "repeat sound") startle();
      act();
    }
    expect(bat.x).toBeLessThan(39);
    if (trigger === "repeat sound") {
      expect(Math.abs(bat.vy ?? 0)).toBeGreaterThan(1);
    } else {
      expect(bat.y).toBe(9);
      let changedAxis = false;
      for (let i = 0; i < 24; i++) {
        advanceTicks(world);
        act();
        changedAxis ||= Math.abs(bat.vy ?? 0) > 1;
      }
      expect(changedAxis).toBe(true);
    }
    expect(
      drainSounds(world).filter((sound) => sound.tags[0] === "bat-takeoff"),
    ).toHaveLength(1);
  },
);

test("a bat spawns independently of the hostile pack beyond the spawn approach", () => {
  const sim = createSimulation(roomRecipe(), {
    combat: true,
    caveMobs: true,
    random: () => 0,
  });
  const player = sim.join("dwarf");
  const bats = () =>
    Object.values(sim.world.players).filter((entity) =>
      entity.monster === "bat"
    );
  sim.advanceTicks(40);
  expect(bats()).toHaveLength(0);
  Object.assign(player, { x: 36, y: 12 });
  sim.advanceTicks(40);
  expect(bats()).toHaveLength(1);
  expect(bats()[0]).toMatchObject({ npc: true, health: 1 });
  expect(
    Object.values(sim.world.players).some((entity) =>
      entity.monster === "skeleton"
    ),
  ).toBe(true);
});

test.each([[1, "bat-death"], [2, "bat-hurt"]] as const)(
  "a swing against a bat with %i HP plays %s",
  (health, cue) => {
    const sim = createSimulation(authoredRecipe(), {
      combat: true,
      combatAudio: true,
    });
    const player = sim.join("dwarf");
    const bat = enableLocomotion(
      addPlayer(sim.world, "bat", { x: 7, y: 6, z: 1 }),
    );
    Object.assign(bat, { monster: "bat", npc: true, health });
    sim.enqueue(player.id, { type: "hotbar-select", slot: 0 });
    sim.advanceTicks(50);
    expect(bat.health).toBe(health);
    expect(player.attackHitTick).toBeUndefined();
    sim.enqueue(player.id, { type: "sword-prepare" });
    sim.enqueue(player.id, { type: "sword-release", octant: 6 });
    sim.advanceTicks(10);
    expect(bat.health).toBe(health - 1);
    expect(
      drainSounds(sim.world).filter((event) => event.source === bat.id)
        .map((event) => event.tags),
    ).toEqual([[cue]]);
  },
);

test("equally audible footsteps send a bat away from the first sound", () => {
  for (const first of [-1, 1]) {
    const { world } = worldBuilder().planar().base(STONE).bounds({
      minX: 32,
      maxX: 95,
      minY: 0,
      maxY: 15,
      minZ: 0,
      maxZ: 7,
    }).build();
    for (let x = 33; x <= 94; x++) writeTile(world, x, 9, 1, OPEN);
    const bat = enableLocomotion(
      addPlayer(world, "bat", { x: 64, y: 9, z: 1 }),
    );
    bat.monster = "bat";
    const act = createBatAI(world, bat, () => 0);
    for (const direction of [first, -first]) {
      recordSound(world, {
        x: 64 + direction,
        y: 9,
        z: 1,
        source: "dwarf",
        tags: ["step", "run"],
      });
    }
    act();
    expect(Math.sign(bat.x - 64)).toBe(-first);
  }
});
