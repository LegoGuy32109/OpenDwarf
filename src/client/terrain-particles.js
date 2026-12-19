// @ts-check

import { PROTECTED_BRICK } from "../shared/materials.js";
import { TUTORIAL_GATE } from "../shared/tutorial-dungeon.js";
import { protectedBrickUv } from "./tutorial-art.js";
import { miningTicks } from "../shared/mining.js";
import { oreUv, surfaceAt, terrainUv } from "../shared/surface.js";
import { OPEN, readTile } from "../shared/terrain.js";
import { tileKey, tileVisibility } from "../shared/visibility.js";
import { TICK_MS } from "../shared/world.js";

/** @typedef {import('./scene-types.js').Scene} Scene */
/** @typedef {Pick<Scene, "world"|"viewMode"|"viewZ"|"visibility"|"mining">} ParticleScene */
/** @typedef {[number, number, number, number]} Uv */
/** @typedef {{x:number,y:number,z:number,rock:Uv,ore:Uv|null,brick?:boolean}} ChipSurface */
/** @typedef {ChipSurface & {id:string,startTick?:number,pulse:number}} MiningTarget */
/** @typedef {{id:string,x:number,y:number,z:number}} Runner */
/** @typedef {{x:number,y:number,vx:number,vy:number,z:number,started:number,lifetime:number,size:number,shade:number,lift:number,rock:Uv,ore:Uv|null,sprint:boolean,brick?:boolean}} Chip */
/** @typedef {{x:number,y:number,size:number,opacity:number,shade:number,rock:Uv,ore:Uv|null,sprint:boolean,brick?:boolean}} DrawChip */

const TEXELS = 16;
const MAX_CHIPS = 144;
const DIG_CHIP_MS = 120;
const SPRINT_CHIP_DISTANCE = 0.26;
const EDGES = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** @param {Uv} uv @param {number} x @param {number} y @param {number} size @returns {Uv} */
function crop(uv, x, y, size) {
  return [
    uv[0] + uv[2] * x / TEXELS,
    uv[1] + uv[3] * y / TEXELS,
    uv[2] * size / TEXELS,
    uv[3] * size / TEXELS,
  ];
}

/** @param {ParticleScene} scene @param {number} x @param {number} y @param {number} z */
function visible(scene, x, y, z) {
  return scene.viewMode === "master" ||
    tileVisibility(scene.visibility, x, y, z, scene.world) === "visible";
}

/** Use one chip pool for digging, breaking, and sprinting. */
export function createTerrainParticles() {
  /** @type {Map<string, MiningTarget>} */
  let watched = new Map();
  /** @type {Map<string, MiningTarget>} */
  let nextWatched = new Map();
  /** @type {Map<string,Runner & {distance:number}>} */
  let running = new Map();
  /** @type {Map<string,Runner & {distance:number}>} */
  let nextRunning = new Map();
  /** @type {Chip[]} */
  const chips = [];
  /** @type {DrawChip[]} */
  const draw = [];
  const visibleGateBricks = new Set();
  /** @type {Scene["world"] | undefined} */
  let world;
  /** @type {Scene["viewMode"] | undefined} */
  let viewMode;

  /** @param {ChipSurface} target @param {number} now @param {{x:number,y:number,vx:number,vy:number,lifetime:number,maxSize:number,lift?:number,sprint?:boolean}} launch */
  function emit(
    target,
    now,
    { x, y, vx, vy, lifetime, maxSize, lift = 0.06, sprint = false },
  ) {
    const size = 2 + Math.floor(Math.random() * (maxSize - 1));
    const u = Math.floor(Math.random() * (TEXELS - size + 1));
    const v = Math.floor(Math.random() * (TEXELS - size + 1));
    chips.push({
      x: target.x + x,
      y: target.y + y,
      vx,
      vy,
      z: target.z,
      started: now,
      lifetime,
      lift,
      sprint,
      size: size / TEXELS,
      shade: 1 - Math.random() * 0.35,
      rock: crop(target.rock, u, v, size),
      ore: target.ore && crop(target.ore, u, v, size),
      brick: target.brick,
    });
  }

  /** @param {ChipSurface} target @param {number} now */
  function burst(target, now) {
    for (let i = 0; i < 12; i++) {
      const x = ((i % 4) + 0.25 + Math.random() * 0.5) / 4;
      const y = (Math.floor(i / 4) + 0.25 + Math.random() * 0.5) / 3;
      emit(target, now, {
        x,
        y,
        vx: (x - 0.5) * 2.1,
        vy: (y - 0.5) * 2.1,
        lifetime: 280 + Math.random() * 130,
        maxSize: 4,
      });
    }
  }

  /** @param {MiningTarget} target @param {number} now */
  function dig(target, now) {
    for (let i = target.pulse % 2; i < EDGES.length; i += 2) {
      const [nx, ny] = EDGES[i];
      const along = (Math.random() - 0.5) * 0.55;
      const speed = 0.6 + Math.random() * 0.4;
      const spread = along * 0.4;
      emit(target, now, {
        x: 0.5 + nx * 0.34 - ny * along,
        y: 0.5 + ny * 0.34 + nx * along,
        vx: nx * speed - ny * spread,
        vy: ny * speed + nx * spread,
        lifetime: 200 + Math.random() * 80,
        maxSize: 3,
      });
    }
  }

  /** @param {ParticleScene} scene @param {Runner} runner @param {number} dx @param {number} dy @param {number} now */
  function kick(scene, { x, y, z }, dx, dy, now) {
    const tx = Math.floor(x + 0.5);
    const ty = Math.floor(y + 0.5);
    const tile = surfaceAt(
      scene.world,
      tx,
      ty,
      scene.viewZ,
      scene.viewMode,
      scene.visibility,
    );
    if (!tile || tile.seen !== "visible" || tile.z !== z - 1) return;
    const target = {
      x,
      y,
      z,
      rock: terrainUv(tile, tx, ty),
      ore: oreUv(scene.world, tile, tx, ty),
    };
    for (const side of [-1, 1]) {
      const spread = side * (0.12 + Math.random() * 0.34);
      const speed = 1.5 + Math.random() * 0.85;
      emit(target, now, {
        x: 0.5 - dx * 0.18 - dy * side * 0.11,
        y: 0.86 - dy * 0.18 + dx * side * 0.11,
        vx: -dx * speed - dy * spread,
        vy: -dy * speed + dx * spread,
        lifetime: 250 + Math.random() * 100,
        maxSize: 3,
        lift: 0.15 + Math.random() * 0.09,
        sprint: true,
      });
    }
  }

  /** @param {ParticleScene} scene @param {Runner[]} runners @param {number} now */
  function sprintChips(scene, runners, now) {
    nextRunning.clear();
    for (const runner of runners) {
      const previous = running.get(runner.id);
      if (!previous || previous.z !== runner.z) {
        nextRunning.set(runner.id, {
          ...runner,
          distance: SPRINT_CHIP_DISTANCE,
        });
        continue;
      }
      const dx = runner.x - previous.x, dy = runner.y - previous.y;
      const step = Math.hypot(dx, dy);
      // Corrections and teleports do not count as steps.
      const distance = step > 0.5 ? 0 : previous.distance + step;
      const emitStep = step > 0 && distance >= SPRINT_CHIP_DISTANCE;
      if (emitStep) kick(scene, runner, dx / step, dy / step, now);
      nextRunning.set(runner.id, {
        ...runner,
        distance: emitStep
          ? Math.min(distance - SPRINT_CHIP_DISTANCE, SPRINT_CHIP_DISTANCE)
          : distance,
      });
    }
    [running, nextRunning] = [nextRunning, running];
  }

  /** @param {ParticleScene} scene @param {number} now @param {boolean} enabled @param {Runner[]} [runners] */
  function frame(scene, now, enabled, runners = []) {
    draw.length = 0;
    if (!enabled || world !== scene.world || viewMode !== scene.viewMode) {
      watched.clear();
      visibleGateBricks.clear();
      running.clear();
      chips.length = 0;
      world = scene.world;
      viewMode = scene.viewMode;
    }
    if (
      !enabled ||
      (world.planeZ === undefined && world.floorStyle !== "tutorial-world")
    ) return draw;
    if (world.floorStyle === "tutorial-world") {
      for (const { x, y, z } of TUTORIAL_GATE) {
        const seen = z === scene.viewZ && visible(scene, x, y, z);
        const material = readTile(world, x, y, z);
        if (seen && material === PROTECTED_BRICK) {
          visibleGateBricks.add(x);
        } else if (visibleGateBricks.delete(x) && seen && material === OPEN) {
          burst(
            { x, y, z, rock: protectedBrickUv, ore: null, brick: true },
            now,
          );
        }
      }
    }

    for (const target of watched.values()) {
      const { x, y, z } = target;
      if (
        z === scene.viewZ && visible(scene, x, y, z) &&
        readTile(world, x, y, z) === OPEN
      ) burst(target, now);
    }
    nextWatched.clear();
    for (
      const { id, x, y, z, startTick, paused, progress } of scene.mining ?? []
    ) {
      if (paused || z !== scene.viewZ || !visible(scene, x, y, z)) continue;
      const key = tileKey(x, y, z);
      if (nextWatched.has(key)) continue;
      const tile = surfaceAt(world, x, y, z, scene.viewMode, scene.visibility);
      if (!tile || tile.z !== z) continue;
      const ticks = miningTicks(tile.material);
      if (ticks === null) continue;
      const previous = watched.get(key);
      const duration = ticks * TICK_MS;
      const pulse = Math.floor(
        Math.min(progress * duration, duration - 1) / DIG_CHIP_MS,
      );
      const sameAction = previous?.id === id &&
        previous.startTick === startTick;
      const target = {
        x,
        y,
        z,
        id,
        startTick,
        pulse: sameAction ? Math.max(previous.pulse, pulse) : pulse,
        rock: terrainUv(tile, x, y),
        ore: oreUv(world, tile, x, y),
      };
      if (!sameAction || pulse > previous.pulse) {
        dig(target, now);
      }
      nextWatched.set(key, target);
    }
    [watched, nextWatched] = [nextWatched, watched];
    sprintChips(scene, runners, now);
    if (chips.length > MAX_CHIPS) chips.splice(0, chips.length - MAX_CHIPS);
    let live = 0;
    for (const chip of chips) {
      const age = now - chip.started;
      if (age >= chip.lifetime) continue;
      chips[live++] = chip;
      const t = age / chip.lifetime;
      const distance = age / 1000 * (1 - t * 0.45);
      const x = chip.x + chip.vx * distance;
      const y = chip.y + chip.vy * distance - 4 * chip.lift * t * (1 - t);
      if (
        chip.z !== scene.viewZ ||
        !visible(scene, Math.floor(x), Math.floor(y), chip.z)
      ) continue;
      draw.push({
        x,
        y,
        size: chip.size,
        opacity: Math.min(1, (1 - t) * 4),
        shade: chip.shade,
        rock: chip.rock,
        ore: chip.ore,
        sprint: chip.sprint,
        brick: chip.brick,
      });
    }
    chips.length = live;
    return draw;
  }

  return { frame };
}
