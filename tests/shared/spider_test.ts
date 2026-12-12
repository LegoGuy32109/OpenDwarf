import { expect, test } from "bun:test";
import { ENCOUNTER_ROOMS } from "../../src/shared/encounter-rooms.js";
import { enableLocomotion, moveEntity } from "../../src/shared/locomotion.js";
import {
  ENEMY_PUNCH,
  MELEE_WEAPONS,
  meleeActionLocked,
  swingEntries,
} from "../../src/shared/melee.js";
import { createSimulation } from "../../src/shared/simulation.js";
import { drainSounds } from "../../src/shared/sound.js";
import {
  createSpiderLunge,
  SPIDER_RECOVERY_TICKS,
} from "../../src/shared/spider.js";
import { OPEN, readTile, STONE, writeTile } from "../../src/shared/terrain.js";
import { addPlayer, advanceTicks } from "../../src/shared/world.js";
import { buildWorld } from "../../src/shared/world-builder.js";
import { authoredRecipe, roomRecipe } from "../../src/shared/world-recipes.js";

function lungeFixture() {
  const { world } = buildWorld(authoredRecipe());
  const spider = enableLocomotion(
    addPlayer(world, "spider", { x: 6, y: 6, z: 1 }),
  );
  const action = createSpiderLunge(world, spider);
  return { world, spider, action };
}

test("the spider stays still while charge scales its lunge from two to three tiles", () => {
  for (const [ticks, reach] of [[7, 2], [14, 3], [20, 3]]) {
    const { world, spider, action } = lungeFixture();
    action.charge();
    for (let i = 0; i < ticks; i++) {
      advanceTicks(world);
      action.step();
    }
    expect(spider.x).toBe(6);
    expect(spider.crouching).toBe(true);
    action.release(0);
    expect(spider.crouching).toBeUndefined();
    for (let i = 0; i < Math.ceil(reach / 0.2); i++) {
      advanceTicks(world);
      action.step();
    }
    expect(spider.x).toBeCloseTo(6 + reach, 6);
    expect(spider.spiderRecoveryUntil).toBe(world.tick + SPIDER_RECOVERY_TICKS);
    expect(action.busy).toBe(true);
    advanceTicks(world, SPIDER_RECOVERY_TICKS);
    expect(action.busy).toBe(false);
  }
});

test("a lunge stops at the first player, and terrain blocks the strike", () => {
  for (const wall of [false, true]) {
    const { world, spider, action } = lungeFixture();
    const front = addPlayer(world, "front", { x: wall ? 7.75 : 7, y: 6, z: 1 });
    const back = addPlayer(world, "back", { x: 8.5, y: 6, z: 1 });
    front.health = back.health = 6;
    if (wall) writeTile(world, 7, 6, 1, STONE);
    action.charge();
    advanceTicks(world, 14);
    action.release(0);
    const contacts = [];
    for (let i = 0; i < 16; i++) {
      advanceTicks(world);
      const target = action.step();
      if (target) contacts.push(target.id);
    }
    expect(contacts).toEqual(wall ? [] : [front.id]);
    expect(spider.x).toBeLessThanOrEqual(wall ? 6.25 : 6.51);
  }
});

test("a half-charged lunge catches a dwarf walking straight away", () => {
  const { world, action } = lungeFixture();
  const dwarf = enableLocomotion(
    addPlayer(world, "dwarf", { x: 7, y: 6, z: 1 }),
  );
  dwarf.health = 6;
  action.charge();
  for (let i = 0; i < 7; i++) {
    advanceTicks(world);
    moveEntity(world, dwarf.id, 1, 0);
  }
  action.release(0);
  const contacts = [];
  for (let i = 0; i < 10; i++) {
    advanceTicks(world);
    moveEntity(world, dwarf.id, 1, 0);
    const target = action.step();
    if (target) contacts.push(target.id);
  }
  expect(contacts).toEqual([dwarf.id]);
});

test("a spider release just below half charge uses a zombie-length bite and its recovery", () => {
  const sim = createSimulation(roomRecipe(1, { encounters: true }), {
    combat: true,
    encounters: true,
    random: () => 0.4,
  });
  const room = ENCOUNTER_ROOMS.spider;
  const spider = sim.world.players["monster-spider"];
  const player = sim.join("dwarf");
  expect(readTile(sim.world, room.doorX, room.doorY - 1, 1)).toBe(OPEN);
  expect(readTile(sim.world, room.doorX, room.doorY, 1)).toBe(OPEN);
  expect(readTile(sim.world, room.doorX, room.doorY + 1, 1)).toBe(OPEN);
  Object.assign(player, { x: spider.x + 0.8, y: spider.y });
  sim.advanceTicks(4);
  expect(spider.crouching).toBe(true);
  expect(
    drainSounds(sim.world).filter((event) => event.source === spider.id)
      .map((event) => event.tags),
  ).toEqual([["spider-ambient"], ["spider-charge"]]);
  const { x, y } = spider;
  sim.advanceTicks(3);
  expect(spider).toMatchObject({ x, y, crouching: true });
  expect(player.health).toBe(6);
  sim.advanceTicks(3);
  expect(spider.crouching).toBeUndefined();
  expect(spider).toMatchObject({ x, y });
  expect(spider.spiderRecoveryUntil).toBeUndefined();
  const bite = swingEntries(sim.world).find((swing) => swing.id === spider.id);
  expect(bite).toMatchObject({ kind: ENEMY_PUNCH, octant: 0 });
  expect(
    drainSounds(sim.world).filter((event) => event.source === spider.id)
      .map((event) => event.tags),
  ).toEqual([]);
  expect(player.health).toBe(6);
  const windup = MELEE_WEAPONS[ENEMY_PUNCH].windup;
  sim.advanceTicks(bite!.startTick + windup - sim.world.tick);
  expect(player.health).toBe(5);
  expect(meleeActionLocked(sim.world, spider)).toBe(true);
  sim.advanceTicks(5);
  expect(player.health).toBe(5);
  expect(spider.crouching).toBeUndefined();
});
