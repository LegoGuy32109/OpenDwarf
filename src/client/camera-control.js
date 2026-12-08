// @ts-check

import { clamp } from "./context.js";

/** @typedef {import('./client-context.js').Context} Context */

/** @param {Context} ctx @param {number} zoom render scale */
export function setZoomTarget(ctx, zoom) {
  const { scene } = ctx;
  scene.zoomTarget = clamp(zoom, scene.baseZoom * 0.25, scene.baseZoom * 2);
}

/** @param {Context} ctx */
export function toggleFreeCamera(ctx) {
  if (ctx.scene.viewMode === "entity") {
    const camera = ctx.scene.cameraControl;
    if (camera.free) recenterCamera(ctx);
    else camera.free = true;
  }
}

/** @param {Context} ctx */
export function recenterCamera(ctx) {
  const { scene } = ctx;
  scene.cameraControl.free = false;
  scene.zoomTarget = scene.baseZoom;
  scene.hudUntil = performance.now() + 750;
}

/** @param {Context} ctx @param {number} x @param {number} y */
export function dragCamera(ctx, x, y) {
  if (!x && !y) return;
  const { scene } = ctx;
  if (scene.viewMode === "master") {
    scene.camera.x -= x / scene.zoom;
    scene.camera.y -= y / scene.zoom;
  } else {
    const camera = scene.cameraControl;
    camera.free = true;
    camera.x -= x / scene.zoom;
    camera.y -= y / scene.zoom;
  }
}
