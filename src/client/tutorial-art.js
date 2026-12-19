// @ts-check
import { parseArrowMask, recolorArrowMask } from "../shared/arrow-palette.js";
import { TUTORIAL_DUMMY, TUTORIAL_X } from "../shared/tutorial-dungeon.js";
import { arrowCanvas } from "./arrow-palettes.js";

/** @typedef {"keyboard"|"touch"} TutorialInput */
/** @typedef {[number,number,number,number]} Uv */

/** @param {string} text @param {number} x @param {number} y */
function inlay(text, x, y) {
  return Array.from(text, (letter, i) => {
    const index = letter.charCodeAt(0) - 65;
    const uv = /** @type {Uv} */ (
      [index % 8 / 8, Math.floor(index / 8) / 5, 1 / 8, 1 / 5]
    );
    return { x: x + i, y, uv };
  });
}

/** @param {number} x @param {number} y @param {"single"|"double"} [style] */
function chevron(x, y, style = "single") {
  const column = style === "double" ? 1 : 0;
  return { x, y, uv: /** @type {Uv} */ ([column / 8, 4 / 5, 1 / 8, 1 / 5]) };
}

const entranceChevron = chevron(9, 10);

export const tutorialHitInlays = inlay(
  "HIT",
  TUTORIAL_DUMMY.x - 1,
  TUTORIAL_DUMMY.y - 1,
);

const floorInlays = {
  keyboard: [
    entranceChevron,
    ...inlay("W", 4, 9),
    ...inlay("ASD", 3, 10),
    ...inlay("U", 16, 5),
    ...inlay("O", 19, 5),
    ...inlay("ZOOM", 16, 6),
    ...inlay("SHIFT", 18, 12),
    ...inlay("H", 19, 24),
    chevron(21, 24),
    ...inlay("I", 23, 24),
    chevron(25, 24),
    ...inlay("H", 27, 24),
    ...inlay("JKL", 22, 25),
    ...inlay("E", 8, 25),
    ...inlay("I", 12, 25),
    ...inlay("JKL", 11, 26),
    ...inlay("SPACE", 8, 28),
  ],
  touch: [
    entranceChevron,
    ...inlay("DRAG", 3, 10),
    ...inlay("PINCH", 16, 5),
    ...inlay("ZOOM", 16, 6),
    ...inlay("SPRINT", 18, 12),
    ...inlay("TAP", 18, 13),
    chevron(22, 13, "double"),
    ...inlay("TWO", 18, 22),
    ...inlay("FINGER", 18, 23),
    ...inlay("DOUBLE", 18, 24),
    ...inlay("TAP", 18, 25),
    ...inlay("DRAG", 9, 25),
    ...inlay("TAP", 10, 26),
  ],
};

export const tutorialInlays = {
  keyboard: floorInlays.keyboard.map((tile) => ({
    ...tile,
    x: tile.x + TUTORIAL_X,
  })),
  touch: floorInlays.touch.map((tile) => ({ ...tile, x: tile.x + TUTORIAL_X })),
};

/** @param {string} url */
async function readAsset(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cannot load ${url}`);
  return response.json();
}

export async function loadTutorialInlays() {
  const [mask, palette] = await Promise.all([
    readAsset("assets/tutorial/inlays.json"),
    readAsset("assets/tutorial/palette.json"),
  ]);
  const pixels = parseArrowMask(mask);
  return {
    brass: arrowCanvas(recolorArrowMask(pixels, palette)),
    white: arrowCanvas(recolorArrowMask(pixels, {
      outline: "#707070",
      shadow: "#a5a5a5",
      body: "#e6e6e6",
      highlight: "#ffffff",
    })),
  };
}

// Frame order follows scripts/export-tutorial-assets.ts.
const masonry = Array.from(
  { length: 9 },
  (_, i) => /** @type {Uv} */ ([0, i / 9, 1, 1 / 9]),
);

/** @param {number} x @param {number} y @param {boolean} floor */
export function tutorialMasonry(x, y, floor) {
  const brick = y >= 19;
  const variation = (x * 19 + y * 13) % 7 === 0;
  if (!floor) return masonry[variation ? 1 : 5];
  if (brick) {
    if (
      Math.abs(x - TUTORIAL_DUMMY.x) <= 1 && Math.abs(y - TUTORIAL_DUMMY.y) <= 1
    ) {
      return masonry[6];
    }
    if (
      (x === 3 + TUTORIAL_X || x === 12 + TUTORIAL_X) && (y === 24 || y === 27)
    ) return masonry[8];
    return masonry[variation ? 4 : 3];
  }
  if ((x === 3 + TUTORIAL_X || x === 9 + TUTORIAL_X) && (y === 8 || y === 14)) {
    return masonry[7];
  }
  return masonry[x <= 10 + TUTORIAL_X && !variation ? 0 : 1];
}

export const protectedBrickUv = masonry[1];
export const PROTECTED_BRICK_TINT = /** @type {const} */ ([0.69, 0.46, 0.81]);
