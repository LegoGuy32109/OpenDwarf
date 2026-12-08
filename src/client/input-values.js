// @ts-check

/**
 * Reads the current input as plain values: the walk direction, the look and aim
 * direction, and the shop panel's row direction. It owns no state and binds no
 * events (`input.js` does); `interact.js`, `panels.js`, and `loop.js` read here.
 */

import { facingOf } from "../shared/single-plane.js";
import { isPickupGridOpen } from "./pickup-grid.js";

/** @typedef {import('./client-context.js').Context} Context */

export const MOVEMENT_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD"]);

/** @param {number} x @param {number} y @param {number} deadzone */
export function stickDirection(x, y, deadzone) {
  if (Math.hypot(x, y) < deadzone) return { x: 0, y: 0 };
  const octant = Math.round(Math.atan2(y, x) / (Math.PI / 4));
  const directions = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];
  const [dx, dy] = directions[(octant + 8) % 8];
  return { x: dx, y: dy };
}

/** The walk direction from the stick, the D-pad or left stick, or the keys. @param {Context} ctx @returns {{x:number,y:number}} */
export function inputDirection(ctx) {
  const { held, pressed } = ctx;
  if (ctx.joystick.x || ctx.joystick.y) return ctx.joystick;
  // The D-pad walks only with no menu open (`readGamepadAxes`); the left stick always walks.
  if (ctx.gamepadDirection.x || ctx.gamepadDirection.y) {
    return ctx.gamepadDirection;
  }
  return {
    x: Number(held.has("KeyD") || pressed.has("KeyD")) -
      Number(held.has("KeyA") || pressed.has("KeyA")),
    y: Number(held.has("KeyS") || pressed.has("KeyS")) -
      Number(held.has("KeyW") || pressed.has("KeyW")),
  };
}

/** The look stick, IJKL, and controller camera input combined. @param {Context} ctx */
function lookInput(ctx) {
  const controllerCamera = ctx.scene.chatOpen
    ? { x: 0, y: 0 }
    : ctx.gamepadCamera;
  return {
    x: Number(ctx.held.has("KeyL")) - Number(ctx.held.has("KeyJ")) +
      ctx.cameraStick.x + controllerCamera.x,
    y: Number(ctx.held.has("KeyK")) - Number(ctx.held.has("KeyI")) +
      ctx.cameraStick.y + controllerCamera.y,
  };
}

/** IJKL and the on-screen look stick, without the gamepad sticks, which step the panels by the stick step rule. @param {Context} ctx */
export function panelLookInput(ctx) {
  return {
    x: Number(ctx.held.has("KeyL")) - Number(ctx.held.has("KeyJ")) +
      ctx.cameraStick.x,
    y: Number(ctx.held.has("KeyK")) - Number(ctx.held.has("KeyI")) +
      ctx.cameraStick.y,
  };
}

/** The open menu level, or null with none open. The panels and the menu never open together. @param {Context} ctx @returns {import('./menu-nav.js').MenuLevel|null} */
export function openLevel(ctx) {
  if (ctx.bag.isOpen) return "bag";
  if (isPickupGridOpen(ctx.pickupGrid)) return "grid";
  if (ctx.shop.isOpen()) {
    return ctx.shop.level === "items" ? "shop-items" : "shop";
  }
  if (ctx.scene.menu) {
    return ctx.scene.menuPage === "settings" ? "settings" : "menu";
  }
  return null;
}

/** The aim input, held still while an open menu uses the look controls: a menu never also aims, mines, or pans the camera. @param {Context} ctx */
export function cameraInput(ctx) {
  return openLevel(ctx) !== null ? { x: 0, y: 0 } : lookInput(ctx);
}

/** Up or down on the on-screen look stick or the D-pad, for the shop panel. IJKL act on key presses, and the gamepad sticks use `shop.steerStick`. @param {Context} ctx */
export function shopDirection(ctx) {
  return stickDirection(ctx.cameraStick.x, ctx.cameraStick.y, 0.18).y ||
    ctx.gamepadDpad.y;
}

/** Retained movement-facing unless a live eligible gesture overrides it. @param {Context} ctx */
export function actionDirection(ctx) {
  const gesture = ctx.scene.actionGesture;
  if (gesture?.down && gesture.aiming) return { x: gesture.x, y: gesture.y };
  const direction = ctx.scene.chatOpen ? { x: 0, y: 0 } : inputDirection(ctx);
  if (direction.x || direction.y) {
    return stickDirection(direction.x, direction.y, 0.18);
  }
  const player = ctx.scene.world.players[ctx.scene.localId];
  return player ? facingOf(player) : { x: 0, y: 1 };
}
