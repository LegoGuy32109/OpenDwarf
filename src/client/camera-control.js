// @ts-check

/** @typedef {import('./client-context.js').Context} Context */

/** @param {Context} ctx */
export function toggleFreeCamera(ctx) {
  if (ctx.scene.viewMode === "entity") {
    const camera = ctx.scene.cameraControl;
    camera.free = !camera.free;
  }
}

/** @param {Context} ctx */
export function recenterCamera(ctx) {
  ctx.scene.cameraControl.free = false;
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
