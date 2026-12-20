// @ts-check
// Authoritative fixed ticks. No DOM, networking, scheduling, or renderer.
import { acceptMoveIntent } from "./protocol.js";
import { createCaveEncounters } from "./cave-encounters.js";
import { createCaveBats } from "./cave-bats.js";
import { createEncounterAI } from "./encounter-ai.js";
import { ENCOUNTER_ROOMS } from "./encounter-rooms.js";
import { UPPER_ROOM_Z } from "./single-plane.js";
import {
  enteredUpperRoom,
  openTutorialGate,
  TUTORIAL_DUMMY_ID,
  UPPER_CHECKPOINT,
} from "./tutorial-dungeon.js";
import { buildWorld } from "./world-builder.js";
import {
  addPlayer,
  advanceTicks,
  removePlayer,
  setNickname,
  setTyping,
  startMove,
  submitMessage,
  TICK_MS,
} from "./world.js";
import {
  enableLocomotion,
  moveEntity,
  PLAYER_SIZE,
  speedTilesPerSecond,
} from "./locomotion.js";
import {
  cancelMining,
  heldItem,
  holdMining,
  startMining,
  stepMining,
} from "./mining.js";
import { startThrow, stepThrows } from "./throws.js";
import { placeStone } from "./placing.js";
import { decodeControl } from "./control-wire.js";
import {
  canBrowseItemSources,
  collectOverlappingDrops,
  dropFromBag,
  grantStarterLoadout,
  pickUp,
  pickupLine,
} from "./items.js";
import { leaveCorpse, takeFromContainer } from "./containers.js";
import { setHeldItem } from "./held-item.js";
import { createConversations } from "./npc-conversation.js";
import {
  createVisibility,
  recomputeVisibility,
  visibilityPosition,
} from "./visibility.js";
import { seesFrom } from "./reach.js";
import { createStamina, setSprint, stepStamina } from "./stamina.js";
import { generateAround, generateInView } from "./generation.js";
import { createChunkUnloader } from "./chunk-unload.js";
import { recordSteps } from "./sound.js";
import {
  assignSlot,
  equipFromBag,
  finishSwitch,
  selectSlot,
  startHotbar,
} from "./hotbar.js";
import {
  cancelPreparation,
  DEATH_FADE_TICKS,
  ENCOUNTER_HEALTH,
  meleeActionLocked,
  MONSTER_HEALTH,
  prepareSwing,
  releaseSwing,
  setMeleeAim,
  stepMelee,
} from "./melee.js";

/** @typedef {import('./world.js').World} World */
/** @typedef {import('./world-builder.js').WorldDefinition} WorldDefinition */
/** @typedef {(world:World,id:string,params:Record<string,unknown>,random:()=>number)=>()=>void} BehaviorFactory */
/** @typedef {"beforeMovement"|"afterSteps"} BehaviorTiming */
/** @type {Map<string,{factory:BehaviorFactory,timing:BehaviorTiming}>} */
const behaviors = new Map();
registerWorldBehavior("still", () => () => {});
registerWorldBehavior("patrol", (world, id, params) => {
  const start = { ...world.players[id] };
  let sequence = 0;
  const points = /** @type {{x:number,y:number}[]} */ (params.waypoints ?? []);
  let index = 0, visits = 0, pauseUntil = 0;
  /** @param {import('./world.js').Player} player */
  function tilePatrol(player) {
    if (player.move) return;
    const point = points[index];
    const dx = Math.sign(start.x + point.x - player.x),
      dy = Math.sign(start.y + point.y - player.y);
    if (!dx && !dy) {
      index = (index + 1) % points.length;
      return;
    }
    const moved = startMove(world, id, dx, dy, ++sequence);
    if (moved.ok) {
      index = (index + 1) % points.length;
      visits++;
      if (visits % Number(params.pauseEvery ?? 8) === 0) {
        pauseUntil = world.tick + (moved.move?.durationTicks ?? 0) +
          Number(params.pauseTicks ?? 20);
      }
    }
    return;
  }

  /** @param {import('./world.js').Player} player */
  function freePatrol(player) {
    const target = points[index];
    if (
      Math.hypot(player.x - start.x - target.x, player.y - start.y - target.y) <
        0.11
    ) {
      index = (index + 1) % points.length;
      visits++;
      if (visits % Number(params.pauseEvery ?? 8) === 0) {
        pauseUntil = world.tick + Number(params.pauseTicks ?? 20);
      }
    }
    const next = points[index];
    moveEntity(
      world,
      id,
      Math.abs(start.x + next.x - player.x) > 0.1
        ? Math.sign(start.x + next.x - player.x)
        : 0,
      Math.abs(start.y + next.y - player.y) > 0.1
        ? Math.sign(start.y + next.y - player.y)
        : 0,
    );
  }

  return () => {
    const player = world.players[id];
    if (!player || !points.length) return;
    if (world.tick < pauseUntil) {
      moveEntity(world, id, 0, 0);
      return;
    }
    if (player.free) freePatrol(player);
    else tilePatrol(player);
  };
});
/**
 * Ordinary NPCs act before movement. A sound-reactive NPC can act after
 * footsteps have been recorded and before melee impact in the same tick.
 * @param {string} id @param {BehaviorFactory} factory @param {BehaviorTiming} [timing]
 */
export function registerWorldBehavior(id, factory, timing = "beforeMovement") {
  if (!id || behaviors.has(id)) {
    throw new Error(`Behavior already registered: ${id}`);
  }
  if (timing !== "beforeMovement" && timing !== "afterSteps") {
    throw new Error(`Unknown behavior timing: ${timing}`);
  }
  behaviors.set(id, { factory, timing });
}
/** @param {WorldDefinition} definition @param {{random?:()=>number,onPickup?:import('./items.js').AutoPickup,combat?:boolean,encounters?:boolean,caveMobs?:boolean,combatAudio?:boolean,onCombatChange?:()=>void}} [options] */
export function createSimulation(definition, options = {}) {
  const built = buildWorld(definition);
  const { world } = built;
  definition = built.definition;
  const tutorial = world.floorStyle === "tutorial-world";
  const playable = world.planeZ !== undefined || tutorial;
  const combat = (options.combat === true || tutorial) && playable;
  const combatAudio = options.combatAudio === true;
  const encounterCombat = combat && options.encounters === true;
  const caveMobs = combat && options.caveMobs &&
      (world.floorStyle === "spawn-room" || tutorial)
    ? createCaveEncounters(world, options.random)
    : null;
  const caveBats = caveMobs ? createCaveBats(world, options.random) : null;
  /** @type {Array<(contactHits:import('./world.js').Player[])=>boolean>} */
  const encounters = [];
  if (combat && !caveMobs && (!tutorial || encounterCombat)) {
    const roomWorld = world.floorStyle === "spawn-room" || tutorial;
    const species = encounterCombat && roomWorld
      ? /** @type {const} */ (["zombie", "skeleton", "spider"])
      : /** @type {const} */ (["zombie", "skeleton"]);
    for (const [offset, monster] of species.entries()) {
      const room = encounterCombat && roomWorld
        ? ENCOUNTER_ROOMS[monster]
        : null;
      const home = {
        x: room?.x ?? (roomWorld ? 23 : 9) + offset,
        y: room?.y ?? (roomWorld ? 12 : 7),
        z: tutorial ? UPPER_ROOM_Z : world.planeZ ?? 1,
      };
      const id = `monster-${monster}`;
      const spawn = () => {
        const enemy = enableLocomotion(addPlayer(world, id, home, true));
        enemy.npc = true;
        enemy.name = monster[0].toUpperCase() + monster.slice(1);
        enemy.monster = monster;
        enemy.health = MONSTER_HEALTH[monster];
        return enemy;
      };
      const enemy = spawn();
      let step = room
        ? createEncounterAI(world, enemy, room, combatAudio, options.random)
        : undefined;
      let respawnAt = Infinity;
      encounters.push((contactHits) => {
        const current = world.players[id];
        if (current && current.health !== 0) {
          const target = step?.();
          if (target) contactHits.push(target);
          return false;
        }
        if (current) {
          const deathTick = current.hitTick ?? world.tick;
          if (world.tick < deathTick + DEATH_FADE_TICKS) return false;
          removePlayer(world, id);
          if (room) respawnAt = deathTick + 1500 / TICK_MS;
          return true;
        }
        if (!room || world.tick < respawnAt) return false;
        const occupied = Object.values(world.players).some((player) => {
          const clearance = (PLAYER_SIZE + (player.size ?? PLAYER_SIZE)) / 2;
          return player.z === home.z &&
            Math.abs(player.x - home.x) < clearance &&
            Math.abs(player.y - home.y) < clearance;
        });
        if (occupied) return false;
        step = createEncounterAI(
          world,
          spawn(),
          room,
          combatAudio,
          options.random,
        );
        respawnAt = Infinity;
        return true;
      });
    }
  }
  /** @type {WeakMap<import("./world.js").Player,number>} */
  const defeated = new WeakMap();
  /** @type {WeakMap<import("./world.js").Player,number>} */
  const lastItemRequest = new WeakMap();
  const conversations = createConversations(world, options.random);
  /** @type {Map<string,{direction:{x:number,y:number},stamina:ReturnType<typeof createStamina>,visibility:ReturnType<typeof createVisibility>,master:boolean,sequence:number}>} */
  const actors = new Map();
  /** @type {WeakSet<import("./world.js").Player>} */
  const checkpoints = new WeakSet();
  /** @type {(()=>void)[]} */
  const npcs = [];
  /** @type {(()=>void)[]} */
  const afterSteps = [];
  for (const entity of definition.entities) {
    if (!entity.behavior) continue;
    const behavior = behaviors.get(entity.behavior.id);
    if (!behavior) throw new Error(`Unknown behavior: ${entity.behavior.id}`);
    const ticks = behavior.timing === "afterSteps" ? afterSteps : npcs;
    ticks.push(behavior.factory(
      world,
      entity.id,
      entity.behavior.params ?? {},
      options.random ?? Math.random,
    ));
  }
  /** @type {{id:string,message:Record<string,unknown>,done?:(result:Record<string,unknown>)=>void}[]} */
  let actions = [];
  /** @type {{minX:number,minY:number,maxX:number,maxY:number}[]} */
  let views = [];
  const unloader = createChunkUnloader({
    graceMs: definition.unloadGraceTicks * TICK_MS,
  });
  /** @param {string} id */
  function actor(id) {
    let state = actors.get(id);
    if (!state) {
      state = {
        direction: { x: 0, y: 0 },
        stamina: createStamina(),
        visibility: createVisibility(),
        master: false,
        sequence: 0,
      };
      actors.set(id, state);
    }
    return state;
  }
  /** @param {string} id */
  function sees(id) {
    const state = actor(id), player = world.players[id];
    if (player) {
      state.visibility.sample = "";
      recomputeVisibility(
        world,
        state.visibility,
        visibilityPosition(player, world.tick),
      );
    }
    return seesFrom(state.visibility.visible, state.master);
  }
  /** @type {Record<string,(id:string,message:Record<string,unknown>,tile:import('./world.js').Tile)=>Record<string,unknown>>} */
  const actionsByType = {
    "move": (id, message) => {
      const state = actor(id);
      const result = acceptMoveIntent(world, id, {
        dx: Number(message.dx),
        dy: Number(message.dy),
        sequence: Number(message.sequence),
      }, state.sequence);
      state.sequence = result.sequence;
      return result;
    },
    "cancel": (id, message) => {
      actor(id).sequence = Number(message.sequence);
      return { ok: true };
    },
    "input": (id, message) => {
      const state = actor(id);
      const dx = Number(message.dx), dy = Number(message.dy);
      if (
        !Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx) > 1 ||
        Math.abs(dy) > 1
      ) return { ok: false, reason: "invalid input" };
      state.direction = { x: dx, y: dy };
      setSprint(state.stamina, message.sprint === true);
      return { ok: true };
    },
    "mode": (id, message) => {
      actor(id).master = message.mode === "master";
      return { ok: true };
    },
    "mine": (id, _message, tile) => {
      return !playable
        ? startMining(world, id, tile, sees(id))
        : { ok: false, reason: "use mine-hold" };
    },
    "mine-hold": (id, _message, tile) => holdMining(world, id, tile, sees(id)),
    "throw": (id, message) => startThrow(world, id, message.dx, message.dy),
    "mine-cancel": (id, _message) => {
      cancelMining(world, id);
      return { ok: true };
    },
    "place": (id, _message, tile) => placeStone(world, id, tile, sees(id)),
    "hold": (id, message) => {
      return world.players[id].hotbar
        ? equipFromBag(world, world.players[id], String(message.kind))
        : setHeldItem(world, id, String(message.kind));
    },
    "hotbar-select": (id, message) =>
      selectSlot(world, world.players[id], Number(message.slot)),
    "hotbar-assign": (id, message) =>
      assignSlot(
        world,
        world.players[id],
        Number(message.slot),
        String(message.kind),
      ),
    "sword-prepare": (id) => prepareSwing(world, world.players[id]),
    "sword-aim": (id, message) =>
      setMeleeAim(world, world.players[id], message.active === true),
    "sword-cancel": (id) => cancelPreparation(world.players[id]),
    "sword-release": (id, message) =>
      releaseSwing(
        world,
        world.players[id],
        message.octant === null ? null : Number(message.octant),
      ),
    "drop": (id, message) => {
      const result = dropFromBag(world, world.players[id], message.kind);
      if (result.ok) cancelMining(world, id);
      return result;
    },
    "pickup": (id, message, tile) => {
      if (!canBrowseItemSources(heldItem(world.players[id]))) {
        return { ok: false, reason: "use an empty hand or pickaxe" };
      }
      const result = typeof message.source === "string"
        ? takeFromContainer(
          world,
          world.players[id],
          message.source,
          tile,
          message.kind,
          message.count,
        )
        : pickUp(world, id, tile, message.kind, message.count, message.stamp);
      return result.ok
        ? { ...result, line: pickupLine(result.kind, result.count) }
        : result;
    },
    "trade": (id, message) => conversations.offer(id, message),
    "talk": (id, message) => {
      return conversations.ask(id, message.npc, message.choice, message.sale);
    },
    "typing": (id, message) => {
      setTyping(world, id, message.typing === true);
      return { ok: true };
    },
    "message": (id, message) => {
      return { ok: submitMessage(world, id, String(message.text)) };
    },
    "nick": (id, message) => {
      return setNickname(world, id, String(message.name));
    },
  };

  /** @param {string} id @param {Record<string,unknown>} message @returns {Record<string,unknown>} */
  function apply(id, message) {
    const player = Object.hasOwn(world.players, id)
      ? world.players[id]
      : undefined;
    if (!player) return { ok: false, reason: "unknown player" };
    if (
      player.health === 0 &&
      !["input", "cancel", "mode", "message", "nick", "typing"].includes(
        String(message.type),
      )
    ) {
      return { ok: false, reason: "defeated" };
    }
    if (
      [
        "mine",
        "mine-hold",
        "throw",
        "place",
        "pickup",
        "drop",
        "trade",
        "hold",
        "hotbar-select",
        "hotbar-assign",
        "sword-prepare",
        "sword-aim",
        "sword-cancel",
        "sword-release",
      ].includes(
        String(message.type),
      ) && !decodeControl(message)
    ) return { ok: false, reason: "invalid action" };
    if (
      !combat && typeof message.type === "string" &&
      message.type.startsWith("sword-")
    ) {
      return { ok: false, reason: "combat unavailable" };
    }
    if (
      player.hotbar?.pending &&
      ["mine", "mine-hold", "place", "throw", "sword-prepare", "sword-release"]
        .includes(
          String(message.type),
        )
    ) {
      return { ok: false, reason: "switching items" };
    }
    if (
      [
        "mine",
        "mine-hold",
        "place",
        "throw",
        "sword-prepare",
        "sword-release",
        "pickup",
        "drop",
        "trade",
        "talk",
      ]
        .includes(String(message.type)) && meleeActionLocked(world, player)
    ) return { ok: false, reason: "recovering from sword swing" };
    const tile = /** @type {import("./world.js").Tile} */ ({
      x: message.x,
      y: message.y,
      z: message.z,
    });
    if (
      typeof message.type !== "string" ||
      !Object.hasOwn(actionsByType, message.type)
    ) {
      return { ok: false, reason: "unknown action" };
    }
    if (
      (message.type === "drop" || message.type === "pickup") &&
      typeof message.request === "number"
    ) {
      if (message.request <= (lastItemRequest.get(player) ?? -1)) {
        return { ok: false, reason: "duplicate item request" };
      }
      lastItemRequest.set(player, message.request);
    }
    return actionsByType[message.type](id, message, tile);
  }
  const api = {
    world,
    definition: built.definition,
    /** Permissive player spawn. @param {string} id */
    join(id) {
      if (actors.has(id) && Object.hasOwn(world.players, id)) {
        return world.players[id];
      }
      const p = enableLocomotion(addPlayer(world, id, built.spawn()));
      if (combat && !tutorial) startHotbar(p);
      if (encounterCombat || caveMobs || tutorial) p.health = ENCOUNTER_HEALTH;
      actor(id);
      return p;
    },
    /** @param {string} id */
    leave(id) {
      removePlayer(world, id);
      actors.delete(id);
      cancelMining(world, id);
    },
    /** @param {string} id */
    state(id) {
      return actor(id);
    },
    sees,
    /** @param {string} id @param {Record<string,unknown>} message @param {(result:Record<string,unknown>)=>void} [done] */
    enqueue(id, message, done) {
      actions.push({ id, message: structuredClone(message), done });
    },
    /** Hold a direction read by each tick. Browser local input and headless fixtures use this. @param {string} id @param {{x:number,y:number}} direction @param {boolean} [sprint] */
    input(id, direction, sprint = false) {
      if (!Number.isFinite(direction.x) || !Number.isFinite(direction.y)) {
        throw new RangeError("Invalid input direction");
      }
      const state = actor(id);
      state.direction = { ...direction };
      setSprint(state.stamina, sprint);
    },
    /** Explicit camera interest supplied by an adapter. @param {typeof views} next */
    interest(next) {
      views = next.map((v) => ({ ...v }));
    },
    /** @param {number} [count] */
    advanceTicks(count = 1) {
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new RangeError("Invalid tick count");
      }
      for (let i = 0; i < count; i++) {
        advanceTicks(world);
        if (combat) {
          for (const id of actors.keys()) {
            const player = world.players[id];
            if (player) finishSwitch(world, player);
          }
        }
        // Read sight at the action boundary, including any earlier action's edits.
        const pending = actions;
        actions = [];
        for (const action of pending) {
          const result = apply(action.id, action.message);
          action.done?.(result);
        }
        for (const tick of npcs) tick();
        conversations.step();
        for (const [id, state] of actors) {
          const player = world.players[id];
          if (!player) continue;
          const { x, y } = player;
          moveEntity(
            world,
            id,
            state.direction.x,
            state.direction.y,
            speedTilesPerSecond(state.stamina.sprint),
            state.stamina.sprint,
          );
          stepStamina(
            state.stamina,
            Boolean(state.direction.x || state.direction.y) &&
              (player.x !== x || player.y !== y),
          );
        }
        stepMining(world, sees);
        const players = combat
          ? [...actors.keys()].flatMap((id) => world.players[id] ?? [])
          : [];
        /** @type {import('./world.js').Player[]} */
        const contactHits = [];
        let combatChanged = false;
        const cavePlayers = tutorial
          ? players.filter((player) => player.z === UPPER_ROOM_Z)
          : players;
        if (combat) {
          for (const step of encounters) {
            if (step(contactHits)) combatChanged = true;
          }
          if (caveMobs?.(cavePlayers, contactHits)) combatChanged = true;
        }
        recordSteps(world, (id) => actors.get(id)?.stamina.sprint ?? false);
        for (const tick of afterSteps) tick();
        if (combat) {
          // Bats hear the movement from this tick, then move before melee impact.
          if (caveBats?.(cavePlayers)) combatChanged = true;
          if (stepMelee(world, combatAudio, contactHits)) combatChanged = true;
          if (
            tutorial &&
            world.players[TUTORIAL_DUMMY_ID]?.hitTick === world.tick &&
            openTutorialGate(world, TUTORIAL_DUMMY_ID)
          ) {
            combatChanged = true;
          }
          for (const player of players) {
            if (player.health !== 0) {
              if (tutorial && enteredUpperRoom(player)) checkpoints.add(player);
              continue;
            }
            if (!defeated.has(player)) {
              defeated.set(player, player.hitTick ?? world.tick);
              leaveCorpse(world, player);
              cancelMining(world, player.id);
              cancelPreparation(player);
              combatChanged = true;
            }
            const deathTick = defeated.get(player) ?? world.tick;
            if (world.tick < deathTick + DEATH_FADE_TICKS) continue;
            Object.assign(
              player,
              checkpoints.has(player) ? UPPER_CHECKPOINT : built.spawn(),
              {
                health: ENCOUNTER_HEALTH,
                move: null,
              },
            );
            grantStarterLoadout(player);
            if (combat && !tutorial) {
              delete player.hotbar;
              startHotbar(player);
            }
            defeated.delete(player);
            enableLocomotion(player);
            delete player.hitTick;
            delete player.healthBeforeHit;
            delete player.attackHitTick;
            delete player.critTick;
            delete player.stunUntil;
            const state = actor(player.id);
            state.visibility.sample = "";
            state.direction = { x: 0, y: 0 };
          }
        }
        stepThrows(world);
        if (playable) {
          for (const id of actors.keys()) {
            const player = world.players[id];
            if (
              player && (tutorial || player.z === world.planeZ) &&
              !player.npc && player.health !== 0
            ) {
              collectOverlappingDrops(world, player, options.onPickup);
            }
          }
        }
        const terrainInterest = caveMobs
          ? Object.values(world.players).filter((player) =>
            !player.npc && player.health !== 0
          )
          : Object.values(world.players);
        const made = generateAround(world, terrainInterest);
        let remaining = 2 - made;
        for (const view of views) {
          remaining -= generateInView(world, view, remaining);
        }
        if (world.tick % 20 === 0) {
          unloader.update(
            world,
            terrainInterest,
            world.tick * TICK_MS,
            views,
          );
        }
        if (combatChanged) options.onCombatChange?.();
      }
    },
  };
  return api;
}
