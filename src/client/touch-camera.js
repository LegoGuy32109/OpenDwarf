// @ts-check
import { dragCamera, recenterCamera } from "./camera-control.js";
import { clamp } from "./context.js";
import { openLevel } from "./input-values.js";

/** @typedef {import('./client-context.js').Context} Context */
/** @typedef {import('./ui-pointer.js').PointerPoint} Point */
/** @typedef {import('./ui-types.js').UiElement} UiElement */
/** @typedef {Point & {startX:number,startY:number,at:number,control:boolean,routed:boolean}} Touch */

const CHORD_MS = 140;
const TAP_MS = 250;
const DOUBLE_TAP_MS = 320;
const TAP_SLOP = 8;

/** @param {Point} a @param {Point} b */
function pair(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    distance: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

/** @param {Context} ctx @param {ReturnType<typeof import('./ui-pointer.js').createPointerRouter>} router
 * @param {(point:Point)=>void} route single-pointer gameplay
 */
export function createTouchCamera(ctx, router, route) {
  const { scene } = ctx;
  /** @type {Map<number,Touch>} */
  const touches = new Map();
  /** @type {(ReturnType<typeof pair> & {zoom:number,time:number,lastX:number,lastY:number,moved:boolean,cancelled:boolean})|null} */
  let gesture = null;
  /** @type {{x:number,y:number,time:number}|null} */
  let previousTap = null;
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let defer;

  const available = () =>
    !scene.chatOpen && openLevel(ctx) === null &&
    !ctx.ui.joinOpen;

  /** @param {Touch} touch */
  function routeTouch(touch) {
    touch.routed = true;
    route(touch);
  }

  /** @param {number} now */
  function finishGesture(now) {
    if (!gesture) return;
    if (!gesture.cancelled && !gesture.moved && now - gesture.time <= TAP_MS) {
      if (
        previousTap && now - previousTap.time <= DOUBLE_TAP_MS &&
        Math.hypot(gesture.x - previousTap.x, gesture.y - previousTap.y) < 48
      ) {
        recenterCamera(ctx);
        previousTap = null;
      } else previousTap = { x: gesture.x, y: gesture.y, time: now };
    } else previousTap = null;
    gesture = null;
  }

  return {
    /** @param {Point} point @param {UiElement|null} element */
    down(point, element) {
      if (!touches.size && !available()) return false;
      const now = point.at ?? performance.now();
      const control = element?.act === "stick" ||
        element?.id === "btn:interact" || element?.id === "btn:sprint";
      const touch = {
        ...point,
        startX: point.x,
        startY: point.y,
        at: now,
        control,
        routed: false,
      };
      touches.set(touch.id, touch);
      if (gesture) {
        gesture.cancelled = true;
        return true;
      }
      if (touches.size === 2 && available()) {
        const [first] = touches.values();
        const establishedControl = first.control &&
          (now - first.at >= CHORD_MS ||
            Math.hypot(first.x - first.startX, first.y - first.startY) >= 20);
        if (!establishedControl) {
          clearTimeout(defer);
          if (first.routed) router.up(first, true);
          first.routed = false;
          const start = pair(first, touch);
          gesture = {
            ...start,
            lastX: start.x,
            lastY: start.y,
            time: now,
            zoom: scene.zoomTarget,
            moved: false,
            cancelled: false,
          };
          scene.touchGesture = true;
          return true;
        }
        if (!first.routed) {
          clearTimeout(defer);
          routeTouch(first);
        }
      }
      if (
        touches.size === 1 && element &&
        (!control || element.id === "btn:sprint")
      ) {
        defer = setTimeout(() => routeTouch(touch), CHORD_MS);
      } else routeTouch(touch);
      return true;
    },
    /** @param {Point} point */
    move(point) {
      const touch = touches.get(point.id);
      if (!touch) return false;
      touch.x = point.x;
      touch.y = point.y;
      if (gesture) {
        if (scene.touchGesture && touches.size === 2) {
          const [a, b] = touches.values();
          gesture.moved ||= [a, b].some((finger) =>
            Math.hypot(finger.x - finger.startX, finger.y - finger.startY) >
              TAP_SLOP
          );
          if (gesture.moved) {
            const next = pair(a, b);
            dragCamera(ctx, next.x - gesture.lastX, next.y - gesture.lastY);
            gesture.lastX = next.x;
            gesture.lastY = next.y;
            scene.zoomTarget = clamp(
              gesture.zoom * next.distance / Math.max(1, gesture.distance),
              0.25,
              2,
            );
          }
        }
      } else if (touch.routed) router.move(point);
      return true;
    },
    /** @param {Point} point @param {boolean} cancelled */
    up(point, cancelled) {
      const touch = touches.get(point.id);
      if (!touch || !touches.delete(point.id)) return false;
      if (gesture) {
        gesture.cancelled ||= cancelled;
        scene.touchGesture = false;
        scene.hudUntil = 0;
        if (!touches.size) finishGesture(point.at ?? performance.now());
      } else {
        clearTimeout(defer);
        if (!touch.routed && !cancelled) routeTouch(touch);
        if (touch.routed) router.up(point, cancelled);
      }
      return true;
    },
    cancel() {
      clearTimeout(defer);
      touches.clear();
      gesture = previousTap = null;
      scene.touchGesture = false;
    },
  };
}
