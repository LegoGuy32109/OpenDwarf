// @ts-check
// The action lifecycle is shared by pointer, keyboard, and controller input.
import {
  createActionGesture,
  MINING_REFRESH_TICKS,
} from "../shared/single-plane.js";
import { OPEN, readTile } from "../shared/terrain.js";
import { movementContacts, speedTilesPerSecond } from "../shared/locomotion.js";
import { miningTicks } from "../shared/mining.js";
import { highlightedTile } from "../shared/target.js";
import { inReach } from "../shared/reach.js";
import { canBrowseItemSources, hasItemTag } from "../shared/items.js";
import { registerActionCancellation } from "./action-cancellation.js";
import { swingLocked, swingOctant } from "../shared/melee.js";
import { displayedSwitch, heldDisplay, itemSourcesAt } from "./display.js";
import {
  actionDirection,
  cameraInput,
  inputDirection,
  openLevel,
  stickDirection,
} from "./input-values.js";
import { interact, stopMining } from "./interact.js";
import { flash } from "./client-actions.js";
import {
  aimGesture,
  armGesture,
  cancelGesture,
  dragGesture,
  releaseGesture,
} from "./action-gesture.js";

/** @typedef {import('./client-context.js').Context} Context */
/** @typedef {import('../shared/world.js').Tile} Tile */
/** @typedef {{target:Tile|null,facing:{x:number,y:number}|null,tick:number}} MiningState */
/** @typedef {MiningState & {source:string,item:string,startedTick:number|null}} ActionState */
/** @type {WeakMap<Context,ActionState>} */
const states = new WeakMap();
/** @type {WeakMap<Context,number>} */
const aimLeases = new WeakMap();
/** @type {WeakMap<Context,MiningState>} */
const movementMining = new WeakMap();

/** Shared item capabilities govern every input device. @param {string} kind */
export function actionCapabilities(kind) {
  const mine = hasItemTag(kind, "mineable-tool");
  const place = hasItemTag(kind, "placeable");
  const melee = hasItemTag(kind, "melee");
  const throwable = hasItemTag(kind, "throwable");
  return {
    melee,
    aim: melee || throwable || mine || place,
    mine,
    place,
    throwable,
  };
}

/** The action guide uses the press origin and the same octant as the swing.
 * @param {Context} ctx
 */
export function touchActionGuide(ctx) {
  const state = states.get(ctx);
  const gesture = ctx.scene.actionGesture;
  if (
    ctx.scene.inputMode !== "touch" || state?.source !== "pointer" ||
    !gesture.down
  ) return;
  const { melee, mine, place } = actionCapabilities(state.item);
  if (!melee && !mine && !place) return;
  return {
    x: gesture.originX,
    y: gesture.originY,
    octant: gesture.aiming ? swingOctant(gesture.x, gesture.y) : null,
    square: mine || place,
  };
}

/** @param {Context} ctx */
function gestureOf(ctx) {
  return ctx.scene.actionGesture ??= createActionGesture();
}

/** @param {Context} ctx @param {Record<string,unknown>} message @param {(result:Record<string,unknown>)=>void} [done] */
function sendAction(ctx, message, done) {
  if (ctx.isAdmin) return ctx.guest?.send(message) ?? false;
  ctx.simulation?.enqueue(ctx.scene.localId, message, done);
  return Boolean(ctx.simulation);
}

/** @param {Context} ctx @param {boolean} active */
function updateAimLease(ctx, active) {
  const last = aimLeases.get(ctx);
  if (!active) {
    if (aimLeases.delete(ctx)) sendAction(ctx, { type: "sword-aim", active });
    return;
  }
  const tick = ctx.scene.world.tick;
  if (
    last !== undefined && tick >= last && tick - last < MINING_REFRESH_TICKS
  ) return;
  if (sendAction(ctx, { type: "sword-aim", active })) aimLeases.set(ctx, tick);
}

/** @param {Context} ctx @param {{x:number,y:number}} [aim] */
function targetOf(ctx, aim = actionDirection(ctx)) {
  const { scene } = ctx;
  const player = scene.world.players[scene.localId];
  return player ? highlightedTile(player, aim, player.z, scene.world) : null;
}

/** @param {Context} ctx */
function idleAimDirection(ctx) {
  if (ctx.scene.cameraControl?.free) return { x: 0, y: 0 };
  const look = cameraInput(ctx);
  return stickDirection(look.x, look.y, 0.18);
}

/** @param {Context} ctx @param {Tile} tile */
function placeAt(ctx, tile) {
  sendAction(ctx, { type: "place", ...tile }, (result) => {
    if (result.ok) ctx.sounds.own(["place", "stone"], tile);
    else flash(ctx, String(result.reason));
  });
}

/** @param {Context} ctx */
function attackLocked(ctx) {
  const { swings, localId, world } = ctx.scene;
  if (world.players[localId]?.health === 0) return true;
  const swing = swings?.find((entry) => entry.id === localId);
  return Boolean(swing && swingLocked(swing, world.tick));
}

/** A press may be consumed by an explicit pickup or panel interaction. @param {Context} ctx @param {string} source @param {number} [x] @param {number} [y] */
export function pressAction(ctx, source, x = 0, y = 0) {
  if (
    states.has(ctx) || ctx.scene.chatOpen || ctx.scene.menu || attackLocked(ctx)
  ) return;
  cancelMovementMining(ctx);
  const item = heldDisplay(ctx);
  const capabilities = actionCapabilities(item);
  const look = source === "keyboard" ? idleAimDirection(ctx) : null;
  const aim = look && (look.x || look.y) ? look : undefined;
  if (interact(ctx, aim)) return;
  if (
    displayedSwitch(ctx) || ctx.scene.viewMode !== "entity" ||
    !ctx.scene.world.players[ctx.scene.localId]
  ) return;
  if (source === "keyboard" && capabilities.place) {
    const tile = targetOf(ctx, aim);
    ctx.scene.tileAim = null;
    ctx.scene.tileAimMarker = false;
    if (tile) placeAt(ctx, tile);
    return;
  }
  registerActionCancellation(ctx, () => cancelAction(ctx));
  armGesture(gestureOf(ctx), x, y);
  states.set(ctx, {
    source,
    item,
    target: null,
    facing: actionDirection(ctx),
    tick: -Infinity,
    startedTick: null,
  });
  updateAction(ctx);
}

/** Interruptions consume the armed action without placing or throwing. @param {Context} ctx */
export function cancelAction(ctx) {
  const state = states.get(ctx);
  cancelMovementMining(ctx);
  states.delete(ctx);
  updateAimLease(ctx, false);
  ctx.scene.swordAim = null;
  ctx.scene.tileAim = null;
  ctx.scene.tileAimMarker = false;
  cancelGesture(gestureOf(ctx));
  if (state && actionCapabilities(state.item).mine) stopMining(ctx);
  if (state && actionCapabilities(state.item).melee) {
    sendAction(ctx, { type: "sword-cancel" });
  }
  ctx.scene.aim = actionDirection(ctx);
}

/** Called before release too, so item changes and panel openings cannot leak an action. @param {Context} ctx */
function validAction(ctx) {
  const state = states.get(ctx);
  if (!state) return null;
  if (
    ctx.scene.chatOpen || openLevel(ctx) !== null ||
    ctx.scene.viewMode !== "entity" ||
    attackLocked(ctx) || displayedSwitch(ctx) ||
    heldDisplay(ctx) !== state.item ||
    !ctx.scene.world.players[ctx.scene.localId]
  ) {
    cancelAction(ctx);
    return null;
  }
  return state;
}

/** @param {Context} ctx */
function cancelMovementMining(ctx) {
  if (movementMining.get(ctx)?.target) stopMining(ctx);
  movementMining.delete(ctx);
}

/** @param {Context} ctx */
function updateIdleAim(ctx) {
  const { scene } = ctx;
  const player = scene.world.players[scene.localId];
  scene.tileAim = null;
  scene.tileAimMarker = false;
  if (
    scene.chatOpen || openLevel(ctx) !== null || scene.viewMode !== "entity" ||
    !player || player.health === 0 ||
    displayedSwitch(ctx)
  ) {
    updateAimLease(ctx, false);
    scene.swordAim = null;
    return;
  }
  const item = heldDisplay(ctx);
  const capabilities = actionCapabilities(item);
  const aim = idleAimDirection(ctx);
  const preview = Boolean(aim.x || aim.y);
  const target = canBrowseItemSources(item)
    ? targetOf(ctx, preview ? aim : actionDirection(ctx))
    : null;
  if (target && itemSourcesAt(ctx, target).length && !attackLocked(ctx)) {
    scene.tileAim = target;
    scene.tileAimMarker = true;
    updateAimLease(ctx, false);
    scene.swordAim = null;
    return;
  }
  updateAimLease(ctx, capabilities.melee && preview);
  if (!capabilities.melee) {
    scene.swordAim = null;
    if (
      (capabilities.mine || capabilities.place) && preview &&
      !ctx.confirmKeyHeld && !attackLocked(ctx)
    ) {
      scene.tileAim = targetOf(ctx, aim);
      scene.tileAimMarker = true;
    }
    return;
  }
  const move = inputDirection(ctx);
  const facing = actionDirection(ctx);
  const octant = preview
    ? swingOctant(aim.x, aim.y)
    : move.x || move.y
    ? swingOctant(facing.x, facing.y)
    : scene.swordAim?.octant ?? swingOctant(facing.x, facing.y);
  scene.swordAim = { octant, startTick: null, preview };
}

/** Poll aim each frame and renew active mining in world ticks. @param {Context} ctx */
export function updateAction(ctx) {
  const state = validAction(ctx);
  if (!state) {
    updateIdleAim(ctx);
    updateMovementMining(ctx);
    return;
  }
  const capabilities = actionCapabilities(state.item);
  if (capabilities.aim && state.source !== "pointer") {
    const aim = cameraInput(ctx);
    aimGesture(gestureOf(ctx), stickDirection(aim.x, aim.y, 0.18));
  }
  ctx.scene.aim = actionDirection(ctx);
  if (capabilities.mine) {
    const target = targetOf(ctx);
    updateMining(ctx, state, ctx.scene.aim, target);
    ctx.scene.tileAim = states.has(ctx) ? state.target ?? target : null;
    ctx.scene.tileAimMarker = state.source !== "keyboard" &&
      gestureOf(ctx).aiming;
  } else if (capabilities.place) {
    const gesture = gestureOf(ctx);
    ctx.scene.tileAim = gesture.everAimed && !gesture.aiming
      ? null
      : targetOf(ctx);
    ctx.scene.tileAimMarker = state.source === "pointer" || gesture.aiming;
  }
  if (capabilities.melee) {
    const { scene } = ctx;
    scene.tileAim = null;
    scene.tileAimMarker = false;
    if (
      scene.world.tick - state.tick >= MINING_REFRESH_TICKS &&
      sendAction(ctx, { type: "sword-prepare" })
    ) {
      state.tick = scene.world.tick;
      state.startedTick ??= state.tick;
    }
    const gesture = gestureOf(ctx);
    const octant = gesture.aiming
      ? swingOctant(gesture.x, gesture.y)
      : scene.swordAim?.octant ?? swingOctant(scene.aim.x, scene.aim.y);
    scene.swordAim = { octant, startTick: state.startedTick, preview: true };
  }
}

/** Mine a solid tile that blocks the intended step, preferring the current tile. @param {Context} ctx */
function updateMovementMining(ctx) {
  const { world, localId, viewMode, chatOpen } = ctx.scene;
  const player = world.players[localId];
  const direction = inputDirection(ctx);
  if (
    !player || viewMode !== "entity" || chatOpen || openLevel(ctx) !== null ||
    (world.planeZ === undefined && world.floorStyle !== "tutorial-world") ||
    attackLocked(ctx) || displayedSwitch(ctx) ||
    !actionCapabilities(heldDisplay(ctx)).mine ||
    (!direction.x && !direction.y)
  ) return cancelMovementMining(ctx);

  let state = movementMining.get(ctx);
  const current = state?.target;
  const candidates = /** @type {Tile[]} */ ([]);
  movementContacts(
    world,
    player,
    direction.x,
    direction.y,
    speedTilesPerSecond(ctx.stamina.sprint),
    (tile) => {
      if (
        miningTicks(readTile(world, tile.x, tile.y, tile.z)) !== null &&
        inReach(
          world,
          player,
          tile,
          (at) => ctx.scene.visibility.visible.has(`${at.x},${at.y},${at.z}`),
        )
      ) candidates.push(tile);
    },
  );
  const target = candidates.find((tile) => sameTile(current, tile)) ??
    candidates[0];
  if (!target) return cancelMovementMining(ctx);

  if (!state) {
    state = { target: null, facing: null, tick: -Infinity };
    movementMining.set(ctx, state);
    registerActionCancellation(ctx, () => cancelAction(ctx));
  }
  updateMining(ctx, state, null, target);
}

/** @param {Tile|null|undefined} a @param {Tile|null|undefined} b */
function sameTile(a, b) {
  return a != null && b != null && a.x === b.x && a.y === b.y && a.z === b.z;
}

/** @param {Context} ctx @param {MiningState} state @param {{x:number,y:number}|null} facing @param {Tile|null} target */
function updateMining(ctx, state, facing, target) {
  const { world, localId, visibility } = ctx.scene;
  const player = world.players[localId];
  const turned = facing &&
    (facing.x !== state.facing?.x || facing.y !== state.facing?.y);
  const changedContact = !facing && state.target &&
    !sameTile(state.target, target);
  if (turned || changedContact) {
    if (state.target) stopMining(ctx);
    state.target = null;
    state.tick = -Infinity;
    state.facing = facing;
  }
  if (
    state.target &&
    (readTile(world, state.target.x, state.target.y, state.target.z) === OPEN ||
      !inReach(
        world,
        player,
        state.target,
        (tile) => visibility.visible.has(`${tile.x},${tile.y},${tile.z}`),
      ))
  ) {
    stopMining(ctx);
    state.target = null;
    state.tick = -Infinity;
  }
  const candidate = state.target ?? target;
  if (
    !candidate ||
    readTile(world, candidate.x, candidate.y, candidate.z) === OPEN ||
    !inReach(
      world,
      player,
      candidate,
      (tile) => visibility.visible.has(`${tile.x},${tile.y},${tile.z}`),
    )
  ) return;
  state.target = candidate;
  if (world.tick - state.tick >= MINING_REFRESH_TICKS) {
    if (!sendAction(ctx, { type: "mine-hold", ...candidate })) {
      cancelAction(ctx);
      return;
    }
    state.tick = world.tick;
  }
}

/** @param {Context} ctx @param {string} source */
export function releaseAction(ctx, source) {
  const state = validAction(ctx);
  if (!state || state.source !== source) return;
  updateAction(ctx);
  if (!states.has(ctx)) return;
  const capabilities = actionCapabilities(state.item);
  const tile = ctx.scene.tileAim;
  const release = releaseGesture(gestureOf(ctx));
  states.delete(ctx);
  ctx.scene.tileAim = null;
  ctx.scene.tileAimMarker = false;
  if (capabilities.mine) stopMining(ctx);
  else if (capabilities.melee) {
    sendAction(ctx, {
      type: "sword-release",
      octant: ctx.scene.swordAim?.octant ?? null,
    });
    updateIdleAim(ctx);
  } else if (capabilities.place && tile) placeAt(ctx, tile);
  else if (release.result === "throw" && capabilities.throwable) {
    sendAction(ctx, {
      type: "throw",
      dx: release.direction.x,
      dy: release.direction.y,
    });
  }
  ctx.scene.aim = actionDirection(ctx);
}

/** @param {Context} ctx @param {import('../shared/single-plane.js').ActionPointerEvent} event @param {()=>void} confirm */
export function actionPointer(ctx, event, confirm) {
  if (event.phase === "press") {
    if (openLevel(ctx) !== null) confirm();
    else pressAction(ctx, "pointer", event.originX, event.originY);
    return;
  }
  const state = validAction(ctx);
  if (!state || state.source !== "pointer") return;
  if (event.phase === "cancel") return cancelAction(ctx);
  if (actionCapabilities(state.item).aim) {
    dragGesture(gestureOf(ctx), event.x, event.y);
  }
  if (event.phase === "release") releaseAction(ctx, "pointer");
  else updateAction(ctx);
}
