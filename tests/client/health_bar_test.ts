import { expect, test } from "bun:test";
import { healthBarFrames } from "../../src/client/health-bar.js";
import { addPlayer, TICK_MS } from "../../src/shared/world.js";
import { createFixtureWorld } from "../../src/shared/world-builder.js";

test("damage snaps the health fill and drains the trail one authored frame at a time", () => {
  const dwarf = addPlayer(createFixtureWorld(), "dwarf");
  dwarf.health = 6;
  expect(healthBarFrames(dwarf, 20)).toBeNull();
  Object.assign(dwarf, { health: 5, healthBeforeHit: 6, hitTick: 20 });
  expect(healthBarFrames(dwarf, 19)).toBeNull();
  expect(healthBarFrames(dwarf, 20)).toEqual({
    current: 5,
    ghost: 0,
    opacity: 1,
  });
  expect(healthBarFrames(dwarf, 22)).toEqual({
    current: 5,
    ghost: 1,
    opacity: 1,
  });
  expect(healthBarFrames(dwarf, 30)).toEqual({
    current: 5,
    ghost: 5,
    opacity: 1,
  });
});

test("the bar stays up for five seconds after the first hit and 1.5 times longer per extra missing HP", () => {
  const dwarf = addPlayer(createFixtureWorld(), "dwarf");
  for (
    const [health, durationMs] of [
      [5, 5000],
      [4, 7500],
      [3, 11250],
      [2, 16875],
    ]
  ) {
    Object.assign(dwarf, { health, hitTick: 200 });
    const fadeStart = 200 + durationMs / TICK_MS;
    expect(healthBarFrames(dwarf, fadeStart)?.opacity).toBe(1);
    expect(healthBarFrames(dwarf, fadeStart + 150 / TICK_MS)?.opacity).toBe(
      0.5,
    );
    expect(healthBarFrames(dwarf, fadeStart + 300 / TICK_MS)).toBeNull();
  }
  Object.assign(dwarf, { health: 5, healthBeforeHit: 6, hitTick: 200 });
  expect(healthBarFrames(dwarf, 303)?.opacity).toBe(0.5);
  Object.assign(dwarf, { health: 4, healthBeforeHit: 5, hitTick: 303 });
  expect(healthBarFrames(dwarf, 303)?.opacity).toBe(1);
});

test("below one-third health the bar fades to quarter opacity until the dwarf heals", () => {
  const dwarf = addPlayer(createFixtureWorld(), "dwarf");
  Object.assign(dwarf, { health: 1, healthBeforeHit: 2, hitTick: 200 });
  const fadeStart = 200 + 25312.5 / TICK_MS;
  expect(healthBarFrames(dwarf, fadeStart)?.opacity).toBe(1);
  expect(healthBarFrames(dwarf, fadeStart + 150 / TICK_MS)?.opacity).toBe(
    0.625,
  );
  expect(healthBarFrames(dwarf, fadeStart + 300 / TICK_MS)?.opacity).toBe(0.25);
  expect(healthBarFrames(dwarf, 10000)?.opacity).toBe(0.25);
  delete dwarf.hitTick;
  expect(healthBarFrames(dwarf, 10000)?.opacity).toBe(0.25);
  dwarf.health = 2;
  expect(healthBarFrames(dwarf, 10000)).toBeNull();
});

test("a hit inside one fill frame shows no trail, and lethal damage empties the red fill", () => {
  const dwarf = addPlayer(createFixtureWorld(), "dwarf");
  Object.assign(dwarf, { health: 5, healthBeforeHit: 5.05, hitTick: 20 });
  expect(healthBarFrames(dwarf, 20)).toEqual({
    current: 5,
    ghost: 5,
    opacity: 1,
  });
  Object.assign(dwarf, { health: 0, healthBeforeHit: 1, hitTick: 40 });
  expect(healthBarFrames(dwarf, 40)).toEqual({
    current: 32,
    ghost: 27,
    opacity: 1,
  });
  dwarf.npc = true;
  expect(healthBarFrames(dwarf, 40)).toBeNull();
});
