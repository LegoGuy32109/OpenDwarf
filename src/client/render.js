// @ts-check
import { throwVisible } from "./render-items.js";
import { createTerrainParticles } from "./terrain-particles.js";
import { HEALTH_BAR_FRAMES, healthBarFrames } from "./health-bar.js";
import {
  loadTutorialInlays,
  PROTECTED_BRICK_TINT,
  protectedBrickUv,
  tutorialHitInlays,
  tutorialInlays,
  tutorialMasonry,
} from "./tutorial-art.js";
import { FLOOR_Z } from "../shared/single-plane.js";
import { terrainBands } from "../shared/terrain-bands.js";

import {
  chatView,
  liveBubbleItems,
  receiveChat,
  TEXT_SIZE_SCALE,
  thoughtDotLifts,
} from "../shared/chat.js";
import {
  revealedLength,
  speechSchedule,
  voiceFromId,
} from "../shared/speech.js";
import { TICK_MS, Z_LEVELS_BELOW } from "../shared/world.js";
import { seedFromText } from "../shared/generation.js";
import {
  openTerrainAtlas,
  previewStone,
  recolorTerrainAtlas,
} from "./terrain-palette.js";
import {
  CRIT_STUN_TICKS,
  DEATH_FADE_TICKS,
  hurtboxHalfSize,
  MELEE_CHARGE_FRAME_TICKS,
  MELEE_CHARGE_FRAMES,
  MELEE_WEAPONS,
  SWING_ANIMATION_TICKS,
  SWING_FRAME_TICKS,
  SWING_FRAMES,
  SWING_START_DELAY,
  swingApex,
  swingOctant,
  swingOutline,
  swingRecoveryStart,
  timedMeleeRelease,
} from "../shared/melee.js";
import { SPIDER_RECOVERY_TICKS } from "../shared/spider.js";
import { directionMarkers, localCursor } from "./cursor.js";
import { PLAYER_SIZE } from "../shared/locomotion.js";
import { DECAL_FRAMES, decalFrame, heldItem } from "../shared/mining.js";
import {
  cycleIndex,
  DROP_SIZE,
  hasItemTag,
  ITEM_FRAMES,
  itemInfo,
  STONE_SWORD,
} from "../shared/items.js";
import { entityOpacity, tileVisibility } from "../shared/visibility.js";
import { drawUi } from "./ui-draw.js";
import { viewMotionOpacity } from "../shared/view.js";
import {
  buildTerrainMesh,
  FLOATS_PER_QUAD as MESH_FLOATS_PER_QUAD,
  MESH_PASSES,
  meshIsFresh,
} from "./terrain-mesh.js";
import { EDGE_COLOR, emitEdgeShadow, FOG_EDGE_COLOR } from "./terrain-edge.js";
import {
  COBBLESTONE,
  PROTECTED_BRICK,
  STAIR_LANDING,
  STAIR_NORTH,
  stairDirection,
  TUTORIAL_FLOOR,
  TUTORIAL_WALL,
} from "../shared/materials.js";
import { chunkKey } from "../shared/terrain.js";
import {
  ceilingMask,
  DEPTH_TINTS,
  oreUv,
  playerOccluded,
  shadowMaskToAtlasId,
  surfaceColor,
  surfaceGrid,
  terrainUv,
} from "../shared/surface.js";

import { arrowAtlas, createArrowPaletteLoader } from "./arrow-palettes.js";

const TILE = 64;
const HEALTH_BAR_GAP = TILE / 16;
const STAMINA_FRAMES = 9;
const STAMINA_RESERVE_STEPS = 16;
const STAMINA_OFFSET = TILE * 8 / 16;
/** @type {[number,number,number,number]} */
const STAMINA_DRAIN = [26 / 255, 138 / 255, 66 / 255, 0.25];
/** @type {[number,number,number,number]} */
const STAMINA_REFILL = [1, 0.52, 0.13, 0.25];
/** @type {[number,number,number,number]} */
const STAMINA_EXHAUSTED = [1, 0.17, 0.17, 0.25];
const TOUCH_GUIDE_FRAME = 48;
// Top-left corners of the eight 8×8 dots in the authored guide, east first.
const TOUCH_GUIDE_DOTS = [
  [39, 20],
  [36, 36],
  [20, 39],
  [4, 36],
  [1, 20],
  [4, 4],
  [20, 1],
  [36, 4],
];
const TOUCH_GUIDE_SQUARES = [
  [37, 21],
  [37, 37],
  [21, 37],
  [5, 37],
  [5, 21],
  [5, 5],
  [21, 5],
  [37, 5],
];
const SWORD_AIM_OFFSET = TILE * 13 / 16;
const SWING_APEX_MARKER_HALF = TILE * 2 / 16;
// Positions in 16×16 sprite pixels relative to the dwarf's center, east first.
// The diagonal sprite faces northeast in its source tile.
const STREAK_OFFSETS = [
  [4, -8],
  [-1, -1],
  [-8, 4],
  [-15, -1],
  [-20, -8],
  [-15, -15],
  [-8, -20],
  [-1, -15],
];
const UV_QUARTER_TURNS = [
  [0, 1, 2, 3],
  [2, 0, 3, 1],
  [3, 2, 1, 0],
  [1, 3, 0, 2],
];
/** @typedef {"right-handed"|"left-handed"} SwingHandedness */
/** @type {[number,number,number]} The streak color from the playground, #6d1c1c. */
const SWING_TINT = [109 / 255, 28 / 255, 28 / 255];
/** @type {[number,number,number]} */
const TIMED_SWING_TINT = [228 / 255, 163 / 255, 74 / 255];
/** @type {[number,number,number]} */
const RECOVERY_TINT = [0.06, 0.06, 0.07];
const STREAK_SCALE = 0.9;

/** @type {[number,number,number]} */
const HIT_TINT = [1, 0.47, 0.38];
const HIT_SHAKE_MS = 210;
const ATTACK_SHAKE_MS = 140;
const ATTACK_SHAKE_BASE = 2.5;
const HIT_FLASH_MS = 300;
const FLOATS_PER_QUAD = 48;
/** @type {[number,number,number,number]} */
const WHITE = [1, 1, 1, 1];
/** @type {[number,number,number,number]} */
const FLOOR_UV = [0, 5 / 31, 1, 1 / 31];
/** The gold tint of a trader NPC, multiplied into the sprite. */
const TRADER_TINT = [1, 0.78, 0.25];

const VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_position;
layout(location=1) in vec2 a_uv;
layout(location=2) in vec4 a_color;
uniform vec2 u_size;
uniform vec2 u_camera;
uniform float u_zoom;
uniform int u_screen;
out vec2 v_uv;
out vec4 v_color;
void main() {
  vec2 screen = u_screen == 1 ? a_position :
    (a_position - u_camera) * u_zoom + u_size * 0.5;
  gl_Position = vec4((screen / u_size) * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_texture;
in vec2 v_uv;
in vec4 v_color;
out vec4 color;
void main() { vec4 texel = texture(u_texture, v_uv); color = vec4(texel.rgb * v_color.rgb, texel.a * v_color.a); }`;

/** @param {WebGL2RenderingContext} gl @param {number} kind @param {string} source */
function compile(gl, kind, source) {
  const shader = gl.createShader(kind);
  if (!shader) throw new Error("WebGL2 shader unavailable");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(String(gl.getShaderInfoLog(shader)));
  }
  return shader;
}

/** @param {string} src */
function image(src) {
  return new Promise((resolve, reject) => {
    const result = new Image();
    // Builds load assets from another origin (jsDelivr), which WebGL needs CORS for.
    result.crossOrigin = "anonymous";
    result.onload = () => resolve(result);
    result.onerror = () => reject(new Error(`Cannot load ${src}`));
    result.src = src;
  });
}

/** @param {HTMLImageElement} sprite */
function whiteSilhouette(sprite) {
  const canvas = document.createElement("canvas");
  canvas.width = sprite.width;
  canvas.height = sprite.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Cannot create dwarf recovery mask");
  context.drawImage(sprite, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** @param {WebGL2RenderingContext} gl @param {TexImageSource} source @param {number} wrap */
function texture(gl, source, wrap = gl.CLAMP_TO_EDGE) {
  const result = gl.createTexture();
  if (!result) throw new Error("WebGL2 texture unavailable");
  gl.bindTexture(gl.TEXTURE_2D, result);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return result;
}

/** @typedef {{tiles:number,quads:number,miningChips:number,sprintChips:number}} RenderStats Counts of visible terrain tiles, batched quads, and chips drawn in a frame. */
/** @typedef {import('./scene-types.js').Scene} Scene */
/** @typedef {ReturnType<Scene["presentation"]["sightEntries"]>} SpriteEntries */

/** Bind the shared quad vertex format. @param {WebGL2RenderingContext} gl */
function vertexAttributes(gl) {
  for (const [index, count, offset] of [[0, 2, 0], [1, 2, 8], [2, 4, 16]]) {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, count, gl.FLOAT, false, 32, offset);
  }
}

/** @param {HTMLCanvasElement} canvas
 * @param {{onAsset?:(loaded:number,total:number)=>void,swingHandedness?:SwingHandedness,tutorial?:import("./tutorial-art.js").TutorialInput}} [options]
 */
export async function createRenderer(canvas, options = {}) {
  const worldImages = [
    "assets/floor.png",
    "assets/dwarf.png",
    "assets/edge.png",
    "assets/ceiling.png",
    "assets/ore-deposits.png",
    "assets/items.png",
    "assets/cracks.png",
    "assets/terrain.png",
    "assets/monsters.png",
    "assets/sword-swings.png",
    "assets/ui/progress-circle.png",
    "assets/ui/touch-guide.png",
    "assets/ui/touch-guide-square.png",
    "assets/ui/progress-square.png",
    "assets/ui/progress-square-rotate.png",
    "assets/fog-smoked-paper-dark-16.png",
    "assets/ui/health-bar.png",
  ];
  // The font, terrain shade data, and throw palette also report progress.
  const inlays = options.tutorial ? tutorialInlays[options.tutorial] : [];
  const totalAssets = worldImages.length + 3 + (options.tutorial ? 3 : 0);
  let assetCount = 0;
  /** @param {string} source */
  const asset = async (source) => {
    const result = await image(source);
    options.onAsset?.(++assetCount, totalAssets);
    return result;
  };
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
  });
  if (!context) throw new Error("WebGL2 is required to play Open Dwarf");
  const gl = /** @type {WebGL2RenderingContext} */ (context);
  const program = gl.createProgram();
  if (!program) throw new Error("WebGL2 program unavailable");
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(String(gl.getProgramInfoLog(program)));
  }
  const buffer = gl.createBuffer();
  if (!buffer) throw new Error("WebGL2 buffer unavailable");
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  vertexAttributes(gl);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, "u_texture"), 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  // The font also supports in-game text while the remaining textures load.
  const fontImage = await asset("assets/font.png");
  const whiteImage = document.createElement("canvas");
  whiteImage.width = whiteImage.height = 1;
  const whiteContext = whiteImage.getContext("2d");
  if (whiteContext) {
    whiteContext.fillStyle = "#ffffff";
    whiteContext.fillRect(0, 0, 1, 1);
  }
  const reducedMotion = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  );
  /** @type {Record<string,WebGLTexture>} */
  const textures = {
    font: texture(gl, fontImage),
    white: texture(gl, whiteImage),
  };
  const arrowLoader = createArrowPaletteLoader();
  /** Upload recolored arrows once per palette selection, outside rendering.
   * @param {"movement"|"throw"} kind @param {unknown} palette
   */
  async function setArrowPalette(kind, palette) {
    const arrows = await arrowLoader.load(palette);
    const next = texture(gl, arrowAtlas(arrows));
    const key = kind === "movement" ? "movementArrow" : "throwArrow";
    const previous = textures[key];
    textures[key] = next;
    if (previous) gl.deleteTexture(previous);
  }
  let loaded = false;
  /** @type {ReturnType<typeof openTerrainAtlas>|undefined} */
  let terrainAtlas;

  /** @param {HTMLImageElement} image @param {import("./terrain-palette.js").IndexedTerrain} data */
  function loadTerrain(image, data) {
    terrainAtlas = openTerrainAtlas(image, data);
    textures.terrain = texture(gl, image);
    uploadTerrainPalette(terrainAtlas.shades);
  }

  /** @param {import("./terrain-palette.js").Shade[]} palette */
  function uploadTerrainPalette(palette) {
    if (!terrainAtlas) return;
    gl.bindTexture(gl.TEXTURE_2D, textures.terrain);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      recolorTerrainAtlas(terrainAtlas, palette),
    );
  }
  /** Resolves when the world's textures are ready; rejects when one cannot load. */
  const ready = Promise.all([
    Promise.all(worldImages.map(asset)),
    fetch("assets/terrain-shades.json").then((response) => {
      if (!response.ok) throw new Error("Cannot load terrain shade atlas");
      options.onAsset?.(++assetCount, totalAssets);
      return response.json();
    }),
    setArrowPalette("throw", "assets/ui/palettes/gold.json").then(() => {
      options.onAsset?.(++assetCount, totalAssets);
    }),
    options.tutorial
      ? Promise.all([
        asset("assets/tutorial/masonry.png"),
        asset("assets/tutorial/stone-stairs.png"),
        loadTutorialInlays().then((letters) => {
          options.onAsset?.(++assetCount, totalAssets);
          return letters;
        }),
      ])
      : undefined,
  ]).then(([images, terrainData, , tutorial]) => {
    const [
      floor,
      sprite,
      edge,
      ceiling,
      ores,
      items,
      cracks,
      terrain,
      monsters,
      swordSwings,
      progressCircle,
      touchGuide,
      touchGuideSquare,
      progressSquare,
      progressSquareRotate,
      fog,
      healthBar,
    ] = images;
    textures.floor = texture(gl, floor);
    loadTerrain(terrain, terrainData);
    textures.sprite = texture(gl, sprite);
    textures.recovery = texture(gl, whiteSilhouette(sprite));
    textures.monsters = texture(gl, monsters);
    textures.monsterRecovery = texture(gl, whiteSilhouette(monsters));
    textures.swordSwings = texture(gl, swordSwings);
    textures.progressCircle = texture(gl, progressCircle);
    textures.touchGuide = texture(gl, touchGuide);
    textures.touchGuideSquare = texture(gl, touchGuideSquare);
    textures.progressSquare = texture(gl, progressSquare);
    textures.progressSquareRotate = texture(gl, progressSquareRotate);
    textures.edge = texture(gl, edge);
    textures.ceiling = texture(gl, ceiling);
    textures.ores = texture(gl, ores);
    textures.items = texture(gl, items);
    textures.cracks = texture(gl, cracks);
    textures.fog = texture(gl, fog, gl.REPEAT);
    textures.healthBar = texture(gl, healthBar);
    if (tutorial) {
      textures.tutorialMasonry = texture(gl, tutorial[0]);
      textures.stairs = texture(gl, tutorial[1]);
      textures.tutorialInlays = texture(gl, tutorial[2].brass);
      textures.tutorialHit = texture(gl, tutorial[2].white);
    }
    loaded = true;
  });
  /** The join QR code, drawn by the UI layer. @type {WebGLTexture|null} */
  let qrTexture = null;
  const locationSize = gl.getUniformLocation(program, "u_size");
  const locationCamera = gl.getUniformLocation(program, "u_camera");
  const locationZoom = gl.getUniformLocation(program, "u_zoom");
  const locationScreen = gl.getUniformLocation(program, "u_screen");
  /** Vertex floats for the current batch, reused every frame and grown on demand. */
  let vertices = new Float32Array(FLOATS_PER_QUAD * 4096);
  let used = 0;
  /** @type {WebGLTexture|null} */
  let activeTexture = null;
  let activeScreen = false;
  let drawnQuads = 0;
  let drawnTiles = 0;
  let drawnMiningChips = 0;
  let drawnSprintChips = 0;
  const terrainParticles = createTerrainParticles();

  function flush() {
    if (!used || !activeTexture) return;
    gl.bindTexture(gl.TEXTURE_2D, activeTexture);
    gl.uniform1i(locationScreen, activeScreen ? 1 : 0);
    gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, used), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, used / 8);
    used = 0;
  }

  /** @param {number} at @param {number} x @param {number} y @param {number} u @param {number} v @param {number} r @param {number} g @param {number} b @param {number} a */
  function vertex(at, x, y, u, v, r, g, b, a) {
    vertices[at] = x;
    vertices[at + 1] = y;
    vertices[at + 2] = u;
    vertices[at + 3] = v;
    vertices[at + 4] = r;
    vertices[at + 5] = g;
    vertices[at + 6] = b;
    vertices[at + 7] = a;
  }

  /** @param {WebGLTexture} tex @param {boolean} screen */
  function beginQuad(tex, screen) {
    if (activeTexture !== tex || activeScreen !== screen) flush();
    activeTexture = tex;
    activeScreen = screen;
    if (used + FLOATS_PER_QUAD > vertices.length) {
      const grown = new Float32Array(vertices.length * 2);
      grown.set(vertices.subarray(0, used));
      vertices = grown;
    }
  }

  /** @param {WebGLTexture} tex @param {boolean} screen @param {number} x @param {number} y @param {number} w @param {number} h @param {[number,number,number,number]} uv @param {[number,number,number,number]} [color] @param {number} [quarterTurns] */
  function quad(tex, screen, x, y, w, h, uv, color = WHITE, quarterTurns = 0) {
    beginQuad(tex, screen);
    const u = uv[0], v = uv[1], u1 = u + uv[2], v1 = v + uv[3];
    const r = color[0], g = color[1], b = color[2], a = color[3];
    const x1 = x + w, y1 = y + h;
    if (quarterTurns === 0) {
      vertex(used, x, y, u, v, r, g, b, a);
      vertex(used + 8, x1, y, u1, v, r, g, b, a);
      vertex(used + 16, x, y1, u, v1, r, g, b, a);
      vertex(used + 24, x, y1, u, v1, r, g, b, a);
      vertex(used + 32, x1, y, u1, v, r, g, b, a);
      vertex(used + 40, x1, y1, u1, v1, r, g, b, a);
    } else {
      const [nw, ne, sw, se] = UV_QUARTER_TURNS[quarterTurns];
      const us = [u, u1], vs = [v, v1];
      vertex(used, x, y, us[nw & 1], vs[nw >> 1], r, g, b, a);
      vertex(used + 8, x1, y, us[ne & 1], vs[ne >> 1], r, g, b, a);
      vertex(used + 16, x, y1, us[sw & 1], vs[sw >> 1], r, g, b, a);
      vertex(used + 24, x, y1, us[sw & 1], vs[sw >> 1], r, g, b, a);
      vertex(used + 32, x1, y, us[ne & 1], vs[ne >> 1], r, g, b, a);
      vertex(used + 40, x1, y1, us[se & 1], vs[se >> 1], r, g, b, a);
    }
    used += FLOATS_PER_QUAD;
    drawnQuads++;
  }

  /** @param {number} x @param {number} y @param {number} endX @param {number} endY @param {number} width @param {[number,number,number,number]} color */
  function worldLine(x, y, endX, endY, width, color) {
    const dx = endX - x, dy = endY - y;
    const scale = width / (2 * Math.hypot(dx, dy));
    const nx = -dy * scale, ny = dx * scale;
    beginQuad(textures.white, false);
    vertex(used, x - nx, y - ny, 0, 0, ...color);
    vertex(used + 8, endX - nx, endY - ny, 0, 0, ...color);
    vertex(used + 16, x + nx, y + ny, 0, 0, ...color);
    vertex(used + 24, x + nx, y + ny, 0, 0, ...color);
    vertex(used + 32, endX - nx, endY - ny, 0, 0, ...color);
    vertex(used + 40, endX + nx, endY + ny, 0, 0, ...color);
    used += FLOATS_PER_QUAD;
    drawnQuads++;
  }

  /** @param {ReadonlyArray<{x:number,y:number}>} points @param {number} centerX @param {number} centerY @param {number} width @param {[number,number,number,number]} color */
  function worldOutline(points, centerX, centerY, width, color) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      worldLine(
        centerX + a.x * TILE,
        centerY + a.y * TILE,
        centerX + b.x * TILE,
        centerY + b.y * TILE,
        width,
        color,
      );
    }
  }

  /** @param {number} x @param {number} y @param {number} half @param {number} width @param {[number,number,number,number]} color */
  function worldBox(x, y, half, width, color) {
    width = Math.min(width, half);
    const left = x - half, top = y - half, side = 2 * half;
    /** @type {[number,number,number,number]} */
    const uv = [0, 0, 1, 1];
    quad(textures.white, false, left, top, side, width, uv, color);
    quad(textures.white, false, left, y + half - width, side, width, uv, color);
    quad(
      textures.white,
      false,
      left,
      top + width,
      width,
      side - 2 * width,
      uv,
      color,
    );
    quad(
      textures.white,
      false,
      x + half - width,
      top + width,
      width,
      side - 2 * width,
      uv,
      color,
    );
  }

  /** @param {string} value @param {number} x @param {number} y @param {number} scale @param {[number,number,number,number]} [color] */
  function text(value, x, y, scale, color = [0.95, 0.9, 0.78, 1]) {
    let cursor = 0;
    for (const char of value.slice(0, 120)) {
      const code = char.charCodeAt(0);
      if (code >= 33 && code <= 126) {
        const glyph = code - 33;
        quad(textures.font, true, x + cursor, y, 8 * scale, 16 * scale, [
          (glyph % 32) / 32,
          Math.floor(glyph / 32) / 3,
          1 / 32,
          1 / 3,
        ], color);
      }
      cursor += 8 * scale;
    }
    return cursor;
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {[number,number,number,number]} color */
  function rect(x, y, w, h, color) {
    quad(textures.white, true, x, y, w, h, [0, 0, 1, 1], color);
  }

  /**
   * The thought icon (ADR 0006): a small white speech bubble with a dark
   * outline, three rising dots, and a short tail pointing down toward the head.
   * `x`, `y` are the top-left of the icon; `unit` is one icon pixel.
   * @param {number} x @param {number} y @param {number} unit @param {number} now
   */
  function thoughtIcon(x, y, unit, now) {
    const dark = /** @type {[number,number,number,number]} */ ([
      0.08,
      0.08,
      0.1,
      1,
    ]);
    const white = /** @type {[number,number,number,number]} */ ([1, 1, 1, 1]);
    /** @param {number} u0 @param {number} v0 @param {number} w @param {number} h @param {[number,number,number,number]} color */
    const cell = (u0, v0, w, h, color) => {
      const x0 = Math.round(x + u0 * unit);
      const y0 = Math.round(y + v0 * unit);
      rect(
        x0,
        y0,
        Math.round(x + (u0 + w) * unit) - x0,
        Math.round(y + (v0 + h) * unit) - y0,
        color,
      );
    };
    cell(0, 0, 15, 10, dark);
    cell(1, 1, 13, 8, white);
    cell(9, 10, 4, 1, dark);
    cell(10, 9, 2, 2, white);
    cell(10, 11, 2, 1, dark);
    for (const [n, lift] of thoughtDotLifts(now).entries()) {
      cell(2 + n * 4, 4 - lift * 2, 2, 2, dark);
    }
  }

  /** Speech schedules per bubble, built once rather than every frame. @type {Map<string,import('../shared/speech.js').SpeechSchedule>} */
  const schedules = new Map();
  /** @param {string} id @param {string} text */
  function scheduleFor(id, text) {
    const key = `${id}\0${text}`;
    let schedule = schedules.get(key);
    if (!schedule) {
      if (schedules.size >= 200) schedules.clear();
      schedule = speechSchedule(text, voiceFromId(id));
      schedules.set(key, schedule);
    }
    return schedule;
  }

  /** The local player's own chat while the feed lacks it, timed like any feed. @type {import('../shared/chat.js').DisplayChatRecord[]} */
  let echoFeed = [];

  /** @param {Scene} scene @param {number} dpr */
  function drawInterface(scene, dpr) {
    if (!scene.ui) return;
    const toDevice = (/** @type {number} */ value) => Math.round(value * dpr);
    /** @type {import('./ui-draw.js').Painter} */
    const paint = {
      rect(x, y, w, h, color) {
        const x0 = toDevice(x);
        const y0 = toDevice(y);
        rect(x0, y0, toDevice(x + w) - x0, toDevice(y + h) - y0, color);
      },
      text(value, x, y, textScale, color) {
        text(
          value,
          toDevice(x),
          toDevice(y),
          Math.max(1, Math.round(textScale * dpr)),
          color,
        );
      },
      item(kind, x, y, size, alpha) {
        const frame = itemInfo(kind)?.frame;
        if (frame === undefined) return;
        const x0 = toDevice(x);
        const y0 = toDevice(y);
        quad(
          textures.items,
          true,
          x0,
          y0,
          toDevice(x + size) - x0,
          toDevice(y + size) - y0,
          [0, frame / ITEM_FRAMES, 1, 1 / ITEM_FRAMES],
          [1, 1, 1, alpha],
        );
      },
      touchGuide(x, y, size, octant, square) {
        const guide = square ? textures.touchGuideSquare : textures.touchGuide;
        if (!guide) return;
        const x0 = toDevice(x - size / 2);
        const y0 = toDevice(y - size / 2);
        const side = toDevice(size);
        quad(guide, true, x0, y0, side, side, [0, 0, 0.5, 1], [
          1,
          1,
          1,
          0.7,
        ]);
        if (octant === null) return;
        const [dx, dy] =
          (square ? TOUCH_GUIDE_SQUARES : TOUCH_GUIDE_DOTS)[octant];
        const mark = square ? 6 : 8;
        const step = side / TOUCH_GUIDE_FRAME;
        quad(
          guide,
          true,
          x0 + dx * step,
          y0 + dy * step,
          mark * step,
          mark * step,
          [
            0.5 + dx / (2 * TOUCH_GUIDE_FRAME),
            dy / TOUCH_GUIDE_FRAME,
            mark / (2 * TOUCH_GUIDE_FRAME),
            mark / TOUCH_GUIDE_FRAME,
          ],
        );
      },
      qr(x, y, size) {
        if (!qrTexture) return;
        const x0 = toDevice(x);
        const y0 = toDevice(y);
        quad(
          qrTexture,
          true,
          x0,
          y0,
          toDevice(x + size) - x0,
          toDevice(y + size) - y0,
          [0, 0, 1, 1],
        );
      },
    };
    drawUi(paint, scene.ui.layout, scene.ui.state);
    flush();
  }

  /** Draw one frame, then publish what it drew as `renderer.stats`. @param {Scene} scene @param {number} alpha */
  function render(scene, alpha) {
    drawnQuads = 0;
    drawnTiles = 0;
    drawnMiningChips = 0;
    drawnSprintChips = 0;
    draw(scene, alpha);
    renderer.stats = {
      tiles: drawnTiles,
      quads: drawnQuads,
      miningChips: drawnMiningChips,
      sprintChips: drawnSprintChips,
    };
    return loaded;
  }

  /** @typedef {{stamp:import('./terrain-mesh.js').MeshStamp,tiles:number,seen:number,parts:Record<string,{vao:WebGLVertexArrayObject,buffer:WebGLBuffer,vertices:number}>}} MeshEntry */
  /** Master view terrain, one entry per chunk: the mesh and its GPU buffers. @type {Map<string,MeshEntry>} */
  const meshes = new Map();
  let meshFrame = 0;

  /** @param {MeshEntry} entry */
  function releaseMesh(entry) {
    for (const part of Object.values(entry.parts)) {
      gl.deleteVertexArray(part.vao);
      gl.deleteBuffer(part.buffer);
    }
  }

  /** Upload a mesh's passes once, each into its own buffer and vertex array. @param {import('./terrain-mesh.js').TerrainMesh} mesh @returns {MeshEntry['parts']} */
  function uploadMesh(mesh) {
    /** @type {MeshEntry['parts']} */
    const parts = {};
    for (const pass of MESH_PASSES) {
      const data =
        mesh.parts[/** @type {import('./terrain-mesh.js').MeshPass} */ (pass)];
      if (!data.length) continue;
      const partBuffer = gl.createBuffer();
      const partVao = gl.createVertexArray();
      if (!partBuffer || !partVao) throw new Error("WebGL2 buffer unavailable");
      gl.bindVertexArray(partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, partBuffer);
      vertexAttributes(gl);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      parts[pass] = {
        vao: partVao,
        buffer: partBuffer,
        vertices: data.length / 8,
      };
    }
    return parts;
  }

  /** @param {Scene} scene @param {number} cx @param {number} cy @param {number} frame */
  function meshFor(scene, cx, cy, frame) {
    const key = chunkKey(cx, cy);
    let entry = meshes.get(key);
    if (
      !entry || !meshIsFresh(entry.stamp, scene.world, cx, cy, scene.viewZ)
    ) {
      if (entry) releaseMesh(entry);
      const mesh = buildTerrainMesh(
        scene.world,
        cx,
        cy,
        scene.viewZ,
        scene.visibility,
      );
      entry = {
        stamp: {
          viewZ: mesh.viewZ,
          chunks: mesh.chunks,
          versions: mesh.versions,
          tiles: mesh.tiles,
        },
        tiles: mesh.tiles,
        seen: frame,
        parts: uploadMesh(mesh),
      };
      meshes.set(key, entry);
    }
    return entry;
  }

  /** @param {import('./terrain-mesh.js').MeshPass} pass @param {MeshEntry[]} visible */
  function drawMeshPass(pass, visible) {
    const texture = pass === "bands" ? textures.white : textures[pass];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const entry of visible) {
      const part = entry.parts[pass];
      if (!part) continue;
      gl.bindVertexArray(part.vao);
      gl.drawArrays(gl.TRIANGLES, 0, part.vertices);
      drawnQuads += part.vertices * 8 / MESH_FLOATS_PER_QUAD;
    }
  }

  /** @param {number} frame @param {number} visibleCount */
  function pruneMeshes(frame, visibleCount) {
    // Keep the chunks near the view for panning back; free the rest.
    const keep = visibleCount * 4 + 32;
    if (meshes.size > keep) {
      for (const [key, entry] of meshes) {
        if (meshes.size <= keep) break;
        if (entry.seen === frame) continue;
        releaseMesh(entry);
        meshes.delete(key);
      }
    }
  }

  /**
   * Draw master view terrain from the per-chunk meshes. A chunk's mesh is rebuilt
   * only when `meshIsFresh` says its tiles, its neighbors' tiles, or the level
   * changed; panning only moves the camera.
   * @param {Scene} scene @param {number} left @param {number} top @param {number} right @param {number} bottom
   */
  function drawMeshes(scene, left, top, right, bottom) {
    flush();
    const frame = ++meshFrame;
    const chunkLeft = Math.floor(left / 16);
    const chunkRight = Math.floor(right / 16);
    const chunkTop = Math.floor(top / 16);
    const chunkBottom = Math.floor(bottom / 16);
    /** @type {MeshEntry[]} */
    const visible = [];
    for (let cy = chunkTop; cy <= chunkBottom; cy++) {
      for (let cx = chunkLeft; cx <= chunkRight; cx++) {
        const entry = meshFor(scene, cx, cy, frame);
        entry.seen = frame;
        visible.push(entry);
        drawnTiles += entry.tiles;
      }
    }
    gl.uniform1i(locationScreen, 0);
    for (const pass of MESH_PASSES) drawMeshPass(pass, visible);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    pruneMeshes(frame, visible.length);
  }

  /**
   * Draw the terrain of the view tile by tile, every frame. Entity view uses
   * this, because what each tile shows depends on what the player sees.
   * @param {Scene} scene @param {number} left @param {number} top @param {number} right @param {number} bottom
   */
  function drawTilesPerFrame(scene, left, top, right, bottom) {
    // One surface per tile per frame, shared by the floor, edges and masks. The
    // grid has a one-tile border for the right and lower neighbors.
    const surface = surfaceGrid(
      scene.world,
      left,
      top,
      right - left + 3,
      bottom - top + 3,
      scene.viewZ,
      scene.viewMode,
      scene.visibility,
    );
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) drawFloorTile(scene, surface, x, y);
    }
    flush();
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const tile = surface(x, y);
        if (!tile) continue;
        const uv = oreUv(scene.world, tile, x, y, scene.visibility);
        if (!uv) continue;
        quad(
          textures.ores,
          false,
          x * TILE,
          y * TILE,
          TILE,
          TILE,
          uv,
          surfaceColor(tile, scene.world.planeZ !== undefined, x, y),
        );
      }
    }
    flush();
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        emitEdgeShadow(
          scene.world,
          x,
          y,
          scene.viewZ,
          scene.viewMode,
          scene.visibility,
          surface,
          drawEdgeShadow,
          drawFogEdge,
        );
      }
    }
    flush();
    if (scene.world.floorStyle === "tutorial-world") {
      for (
        const [decals, atlas] of /** @type {const} */ ([
          [inlays, textures.tutorialInlays],
          [tutorialHitInlays, textures.tutorialHit],
        ])
      ) {
        for (const { x, y, uv } of decals) {
          if (x < left || x > right || y < top || y > bottom) continue;
          const tile = surface(x, y);
          if (tile?.z !== FLOOR_Z || tile.material !== TUTORIAL_FLOOR) continue;
          quad(
            atlas,
            false,
            x * TILE,
            y * TILE,
            TILE,
            TILE,
            uv,
            surfaceColor(tile, scene.viewZ === FLOOR_Z + 1),
          );
        }
      }
    }
    flush();
    if (scene.world.planeZ !== undefined) return;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) drawBandsTile(surface, x, y);
    }
    flush();
    if (scene.world.floorStyle === "tutorial-world") return;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) drawCeilingTile(scene, surface, x, y);
    }
    flush();
  }
  /** @param {Scene} scene @param {import('../shared/surface.js').SurfaceLookup} surface @param {number} x @param {number} y */
  function drawFloorTile(scene, surface, x, y) {
    const tile = surface(x, y);
    if (!tile) return;
    drawnTiles++;
    const planar = scene.world.planeZ !== undefined;
    const tutorial = scene.world.floorStyle === "tutorial-world";
    const { material } = tile;
    const tread = stairDirection(material);
    const squareStone = material === STAIR_LANDING && !tile.authoredFloor;
    const brick = material === PROTECTED_BRICK;
    const masonry = brick || material === TUTORIAL_WALL ||
      material === TUTORIAL_FLOOR ||
      squareStone;
    const usesTerrain = planar || tutorial || material === COBBLESTONE;
    let tint = surfaceColor(tile, planar, x, y);
    if (
      tutorial && !brick && (tile.depth === 1 || (tread && tile.depth === 0))
    ) {
      tint = surfaceColor({ ...tile, z: FLOOR_Z }, true);
    }
    if (brick) {
      tint = [
        tint[0] * PROTECTED_BRICK_TINT[0],
        tint[1] * PROTECTED_BRICK_TINT[1],
        tint[2] * PROTECTED_BRICK_TINT[2],
        tint[3],
      ];
    }
    quad(
      tread
        ? textures.stairs
        : masonry
        ? textures.tutorialMasonry
        : usesTerrain
        ? textures.terrain
        : textures.floor,
      false,
      x * TILE,
      y * TILE,
      TILE,
      TILE,
      tread
        ? [(material - STAIR_NORTH) / 4, 0, 1 / 4, 1]
        : brick || squareStone
        ? protectedBrickUv
        : masonry
        ? tutorialMasonry(x, y, material !== TUTORIAL_WALL)
        : usesTerrain
        ? terrainUv(tile, x, y)
        : FLOOR_UV,
      tint,
    );
  }

  /** @type {import('./terrain-edge.js').EmitShadow} */
  function drawEdgeShadow(x, y, size, uv) {
    quad(textures.edge, false, x, y, size, size, uv, EDGE_COLOR);
  }

  /** @type {import('./terrain-edge.js').EmitShadow} */
  function drawFogEdge(x, y, size, uv) {
    quad(textures.edge, false, x, y, size, size, uv, FOG_EDGE_COLOR);
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} alpha */
  function emitTerrainBand(x, y, w, h, alpha) {
    quad(textures.white, false, x, y, w, h, [0, 0, 1, 1], [0, 0, 0, alpha]);
  }
  /** @param {import('../shared/surface.js').SurfaceLookup} surface @param {number} x @param {number} y */
  function drawBandsTile(surface, x, y) {
    terrainBands(surface, x, y, TILE, emitTerrainBand);
  }

  /** @param {Scene} scene @param {import('../shared/surface.js').SurfaceLookup} surface @param {number} x @param {number} y */
  function drawCeilingTile(scene, surface, x, y) {
    const mask = ceilingMask(
      scene.world,
      x,
      y,
      scene.viewZ,
      scene.viewMode,
      scene.visibility,
      surface,
    );
    if (!mask) return;
    const frame = shadowMaskToAtlasId(mask) - 1;
    quad(
      textures.ceiling,
      false,
      (x + 0.5) * TILE,
      (y + 0.5) * TILE,
      TILE,
      TILE,
      [0, frame / 15, 1, 1 / 15],
      [1, 1, 1, 0.55],
    );
  }

  /** @typedef {ReturnType<typeof createFrame>} Frame */
  /** @typedef {Frame & ReturnType<typeof drawDrops> & ReturnType<typeof drawSprites>} WorldFrame */
  /** @typedef {WorldFrame & ReturnType<typeof prepareChat>} ChatFrame */
  /** @param {Scene} scene @param {number} alpha */
  function createFrame(scene, alpha) {
    const dpr = globalThis.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    const zoom = dpr * scene.zoom;
    const player = scene.world.players[scene.localId];
    const hit = player?.hitTick;
    const sinceHit = hit === undefined
      ? Infinity
      : (scene.world.tick + alpha - hit) * TICK_MS;
    const hitShake =
      !reducedMotion?.matches && sinceHit >= 0 && sinceHit < HIT_SHAKE_MS
        ? 5 * (1 - sinceHit / HIT_SHAKE_MS) ** 2
        : 0;
    const attackHit = player?.attackHitTick ?? player?.critTick;
    const sinceAttack = (scene.world.tick + alpha - (attackHit ?? -Infinity)) *
      TICK_MS;
    const attackShake = !reducedMotion?.matches && sinceAttack >= 0 &&
        sinceAttack < ATTACK_SHAKE_MS
      ? ATTACK_SHAKE_BASE * (attackHit === player?.critTick ? 4 : 2) *
        (1 - sinceAttack / ATTACK_SHAKE_MS) ** 2
      : 0;
    const cameraX = scene.camera.x +
      ((hitShake ? Math.cos(sinceHit * 0.12) * hitShake : 0) +
          (attackShake ? Math.cos(sinceAttack * 0.12) * attackShake : 0)) *
        dpr / zoom;
    // The in-game keyboard covers the bottom of the screen: center on what is above it.
    const chatTop = scene.ui?.layout.chatTop;
    const lift = chatTop === null || chatTop === undefined
      ? 0
      : (canvas.clientHeight - chatTop) * dpr / 2;
    const cameraY = scene.camera.y + lift / zoom +
      ((hitShake ? Math.sin(sinceHit * 0.16) * hitShake : 0) +
          (attackShake ? Math.sin(sinceAttack * 0.16) * attackShake : 0)) *
        dpr / zoom;
    const hitFlash = sinceHit >= 0 && sinceHit < HIT_FLASH_MS
      ? (reducedMotion?.matches ? 0.14 : 0.27) *
        (1 - sinceHit / HIT_FLASH_MS) ** 2
      : 0;
    // Sprites start on a whole device pixel relative to the camera. At a
    // fractional scale, NEAREST sampling otherwise changes which texel columns
    // are one pixel wider on each frame, so a slow sprite shimmers.
    /** @param {number} world @param {number} camera @param {number} size */
    const snap = (world, camera, size) =>
      camera + (Math.round((world - camera) * zoom + size / 2) - size / 2) /
        zoom;
    const left = Math.floor((cameraX - width / (2 * zoom)) / TILE) - 1;
    const right = Math.ceil((cameraX + width / (2 * zoom)) / TILE) + 1;
    const top = Math.floor((cameraY - height / (2 * zoom)) / TILE) - 1;
    const bottom = Math.ceil((cameraY + height / (2 * zoom)) / TILE) + 1;
    const scale = Math.max(1, Math.round(dpr * 1.5 * scene.uiScale));
    const bubbleScale = scale * TEXT_SIZE_SCALE[scene.textSize];
    return {
      scene,
      alpha,
      dpr,
      width,
      height,
      zoom,
      cameraX,
      cameraY,
      hitFlash,
      snap,
      left,
      right,
      top,
      bottom,
      scale,
      bubbleScale,
    };
  }

  /** @param {Frame} frame */
  function drawTerrain(frame) {
    const { scene, left, top, right, bottom } = frame;
    if (
      scene.viewMode === "master" && scene.world.floorStyle !== "tutorial-world"
    ) {
      drawMeshes(scene, left, top, right, bottom);
      return;
    }
    // One 16px sprite per tile keeps fog and terrain at the same texel scale.
    const columns = right - left + 1;
    const rows = bottom - top + 1;
    quad(
      textures.fog,
      false,
      left * TILE,
      top * TILE,
      columns * TILE,
      rows * TILE,
      [0, 0, columns, rows],
    );
    flush();
    drawTilesPerFrame(scene, left, top, right, bottom);
  }

  /** @param {Frame} frame */
  function drawMining(frame) {
    const { scene } = frame;
    if (!scene.mining?.length) return;
    /** @type {Map<string, NonNullable<Scene["mining"]>[number]>} */
    const crackedTiles = new Map();
    for (const entry of scene.mining) {
      if (entry.z !== scene.viewZ) continue;
      const key = `${entry.x},${entry.y},${entry.z}`;
      if ((crackedTiles.get(key)?.progress ?? -1) < entry.progress) {
        crackedTiles.set(key, entry);
      }
    }
    for (const entry of crackedTiles.values()) {
      const px = entry.x * TILE;
      const py = entry.y * TILE;
      // Excalibur's destroy stages, one per tenth of the mining time.
      const frame = decalFrame(entry.progress);
      const flip = seedFromText(
        `${entry.x},${entry.y},${entry.z}`,
      ) >>> 16;
      const flipX = flip & 1;
      const flipY = (flip >> 1) & 1;
      quad(textures.cracks, false, px, py, TILE, TILE, [
        flipX,
        (frame + flipY) / DECAL_FRAMES,
        flipX ? -1 : 1,
        (flipY ? -1 : 1) / DECAL_FRAMES,
      ]);
    }
    flush();
  }

  /** @param {Frame} frame @param {SpriteEntries} players */
  function drawTerrainParticles(
    { scene, alpha, left, right, top, bottom },
    players,
  ) {
    const enabled = scene.terrainParticles ?? !reducedMotion?.matches;
    const runners = [];
    if (
      enabled &&
      (scene.world.planeZ !== undefined ||
        scene.world.floorStyle === "tutorial-world")
    ) {
      for (const { player, pos, opacity } of players) {
        if (
          !player.sprinting || player.health === 0 || pos.z !== scene.viewZ ||
          pos.x < left - 1 || pos.x > right || pos.y < top - 1 ||
          pos.y > bottom ||
          spriteOpacity(scene, player, pos, opacity, alpha) <= 0
        ) continue;
        const offset = player.id === scene.localId ? scene.renderOffset : null;
        runners.push({
          id: player.id,
          x: pos.x + (offset?.x ?? 0),
          y: pos.y + (offset?.y ?? 0),
          z: pos.z,
        });
      }
    }
    const chips = terrainParticles.frame(
      scene,
      performance.now(),
      enabled,
      runners,
    );
    if (!chips.length) return;
    for (const pass of /** @type {const} */ (["rock", "ore"])) {
      for (const chip of chips) {
        const { x, y, size, opacity, shade } = chip;
        const uv = chip[pass];
        if (!uv || x < left || x > right || y < top || y > bottom) continue;
        const edge = size * TILE;
        const texture = pass === "ore"
          ? textures.ores
          : chip.brick
          ? textures.tutorialMasonry
          : textures.terrain;
        const tint = chip.brick
          ? PROTECTED_BRICK_TINT.map((channel) => channel * shade)
          : [shade, shade, shade];
        quad(
          texture,
          false,
          x * TILE - edge / 2,
          y * TILE - edge / 2,
          edge,
          edge,
          uv,
          [tint[0], tint[1], tint[2], opacity],
        );
        if (pass === "rock") {
          if (chip.sprint) drawnSprintChips++;
          else drawnMiningChips++;
        }
      }
    }
    flush();
  }

  /** @param {Frame} frame */
  function visibleTileAim({ scene }) {
    if (!scene.tileAim) return null;
    const cursor = localCursor(scene);
    if (!cursor) return null;
    const { x, y, z } = cursor.tile;
    if (
      z !== scene.viewZ ||
      tileVisibility(scene.visibility, x, y, z) !== "visible"
    ) return null;
    return {
      x,
      y,
      z,
      place: cursor.preview === "place",
      label: cursor.label,
      opacity: cursor.squareOpacity,
    };
  }

  /** @param {NonNullable<ReturnType<typeof visibleTileAim>>} aim */
  function drawPlacementPreview({ x, y, z }) {
    const surface = { z, depth: 0, seen: "visible", material: COBBLESTONE };
    quad(
      textures.terrain,
      false,
      x * TILE,
      y * TILE,
      TILE,
      TILE,
      terrainUv(surface, x, y),
      [1, 1, 1, 0.5],
    );
  }

  /** @param {Frame} frame @param {NonNullable<ReturnType<typeof visibleTileAim>>} aim */
  function drawTileLabel(
    { width, height, cameraX, cameraY, zoom, dpr },
    { x, y, label },
  ) {
    if (!label) return;
    const scale = Math.max(1, Math.round(dpr));
    const padding = 3 * scale;
    const w = label.length * 8 * scale + 2 * padding;
    const h = 16 * scale + 2 * padding;
    const cx = ((x + 0.5) * TILE - cameraX) * zoom + width / 2;
    const below = ((y + 1) * TILE - cameraY) * zoom + height / 2 + padding;
    const left = Math.round(Math.max(0, Math.min(width - w, cx - w / 2)));
    const top = Math.round(Math.max(0, Math.min(height - h, below)));
    rect(left, top, w, h, [0.08, 0.09, 0.10, 0.9]);
    text(label, left + padding, top + padding, scale);
  }

  /** @param {Frame} frame */
  function drawDrops(frame) {
    const { scene } = frame;
    // Dropped items: one icon per tile, and the kinds on a tile take turns.
    const itemTiles = (scene.items ?? []).filter((entry) =>
      entry.z === scene.viewZ
    );
    for (const entry of scene.world.throws ?? []) {
      if (!throwVisible(scene, entry)) continue;
      const icon = itemInfo(entry.kind)?.frame;
      if (icon === undefined) continue;
      const side = TILE * 0.5;
      quad(
        textures.items,
        false,
        (entry.x + 0.5) * TILE - side / 2,
        (entry.y + 0.5) * TILE - side / 2,
        side,
        side,
        [0, icon / ITEM_FRAMES, 1, 1 / ITEM_FRAMES],
      );
    }
    const itemNow = performance.now();
    for (const entry of itemTiles) {
      const stack = entry.stacks[cycleIndex(entry.stacks.length, itemNow)];
      const frame = itemInfo(stack?.kind)?.frame;
      if (frame === undefined) continue;
      const side = TILE * DROP_SIZE;
      quad(
        textures.items,
        false,
        entry.x * TILE + (TILE - side) / 2,
        entry.y * TILE + (TILE - side) / 2,
        side,
        side,
        [0, frame / ITEM_FRAMES, 1, 1 / ITEM_FRAMES],
      );
    }
    flush();
    return { itemTiles, itemNow };
  }

  /** @param {Scene} scene @param {import('../shared/world.js').Player} player
   * @param {import('../shared/world.js').Tile} pos @param {number} sightOpacity @param {number} alpha */
  function spriteOpacity(scene, player, pos, sightOpacity, alpha) {
    let visible = player.id === scene.localId || scene.viewMode === "master"
      ? 1
      : player.viewMotion
      ? viewMotionOpacity(player.viewMotion, scene.world.tick + alpha)
      : player.free
      ? sightOpacity
      : entityOpacity(
        player,
        scene.world.tick + alpha,
        (x, y, z) => tileVisibility(scene.visibility, x, y, z) === "visible",
        pos,
      );
    if (
      playerOccluded(scene.world, player, scene.viewZ) ||
      player.z < scene.viewZ - Z_LEVELS_BELOW
    ) visible = 0;
    return visible;
  }

  /** @param {Frame} frame @param {SpriteEntries} players */
  function drawSprites(frame, players) {
    const { scene, alpha, width, height, cameraX, cameraY, snap } = frame;
    /** @type {Map<string,number>} */
    const opacity = new Map();
    /** @type {{x:number,y:number,visible:number,recovery:number}|null} */
    let swordAim = null;
    for (const { player, pos, opacity: sightOpacity } of players) {
      const visible = spriteOpacity(scene, player, pos, sightOpacity, alpha);
      opacity.set(player.id, visible);
      if (visible <= 0) continue;
      const offset = player.id === scene.localId
        ? scene.renderOffset
        : { x: 0, y: 0, z: 0 };
      const swing = scene.swings?.find((entry) => entry.id === player.id);
      const facingLeft = swing && swing.octant !== 2 && swing.octant !== 6
        ? swing.octant > 2 && swing.octant < 6
        : player.facingLeft;
      const spriteFrame = player.role === "training-dummy"
        ? 4
        : player.monster === "bat"
        ? 3
        : player.monster === "spider"
        ? 2
        : player.monster === "skeleton"
        ? 1
        : 0;
      const usesMonsterSheet = Boolean(player.monster) ||
        player.role === "training-dummy";
      const frameHeight = usesMonsterSheet ? 1 / 5 : 1;
      const uv = /** @type {[number,number,number,number]} */ ([
        facingLeft ? 1 : 0,
        spriteFrame * frameHeight,
        facingLeft ? -1 : 1,
        frameHeight,
      ]);
      const tick = scene.world.tick + alpha;
      const sprite = usesMonsterSheet ? textures.monsters : textures.sprite;
      if (player.health === 0) {
        const elapsed = Math.max(0, tick - (player.hitTick ?? tick));
        const fade = visible * Math.max(0, 1 - elapsed / DEATH_FADE_TICKS);
        if (fade > 0) {
          const x = snap(player.x * TILE, cameraX, width);
          const y = snap(player.y * TILE, cameraY, height);
          quad(
            sprite,
            false,
            x,
            y,
            TILE,
            TILE,
            uv,
            [...HIT_TINT, fade],
          );
          drawHealthBar(player, tick, x, y, fade);
        }
        opacity.set(player.id, 0);
        continue;
      }
      const depthTint = scene.world.planeZ === undefined && pos.z < scene.viewZ
        ? DEPTH_TINTS[Math.min(scene.viewZ - Math.floor(pos.z), 5)]
        : [1, 1, 1];
      const sinceHit = tick - (player.hitTick ?? -Infinity);
      const tint = sinceHit >= 0 && sinceHit < 3
        ? HIT_TINT
        : player.role === "trader"
        ? depthTint.map((channel, i) => channel * TRADER_TINT[i])
        : depthTint;
      const x = snap((pos.x + offset.x) * TILE, cameraX, width);
      const y = snap((pos.y + offset.y) * TILE, cameraY, height);
      quad(
        sprite,
        false,
        x,
        y,
        TILE,
        TILE,
        /** @type {[number,number,number,number]} */ (uv),
        /** @type {[number,number,number,number]} */ ([...tint, visible]),
      );
      const swingRecovery = swing && tick >= swing.startTick
        ? Math.max(0, tick - swingRecoveryStart(swing)) /
          MELEE_WEAPONS[swing.kind].recovery
        : 1;
      const stunRemaining = (player.stunUntil ?? 0) - tick;
      const stunRecovery = stunRemaining > 0 && stunRemaining <= CRIT_STUN_TICKS
        ? 1 - stunRemaining / CRIT_STUN_TICKS
        : 1;
      const spiderRemaining = (player.spiderRecoveryUntil ?? 0) - tick;
      const spiderRecovery = spiderRemaining > 0
        ? Math.max(0, 1 - spiderRemaining / SPIDER_RECOVERY_TICKS)
        : 1;
      const recovery = player.crouching
        ? 0
        : Math.min(stunRecovery, swingRecovery, spiderRecovery);
      if (recovery < 1) {
        drawRecoveryMask(
          usesMonsterSheet ? textures.monsterRecovery : textures.recovery,
          x,
          y,
          uv,
          recovery,
          visible,
        );
      }
      drawHealthBar(player, tick, x, y, visible);
      if (swing) {
        drawSwing(
          swing,
          tick,
          snap((pos.x + offset.x + 0.5) * TILE, cameraX, width),
          snap((pos.y + offset.y + 0.5) * TILE, cameraY, height),
          visible,
        );
      }
      if (player.id === scene.localId) {
        const kind = scene.heldFeed ?? heldItem(player);
        if (MELEE_WEAPONS[kind] && scene.swordAim?.preview) {
          swordAim = { x, y, visible, recovery };
        } else if (hasItemTag(kind, "throwable")) {
          for (const marker of directionMarkers(scene, player)) {
            const octant = swingOctant(marker.x, marker.y);
            const length = Math.hypot(marker.x, marker.y);
            const cx = (pos.x + offset.x + 0.5) * TILE + marker.x / length * 25;
            const cy = (pos.y + offset.y + 0.5) * TILE + marker.y / length * 25;
            quad(
              textures.throwArrow,
              false,
              snap(cx - 16, cameraX, width),
              snap(cy - 16, cameraY, height),
              32,
              32,
              [0, octant / 8, 1, 1 / 8],
              [1, 1, 1, visible],
            );
          }
        }
      }
    }
    if (swordAim) drawSwordAim(frame, swordAim);
    flush();
    return { players, opacity };
  }

  /** @param {import('../shared/world.js').Player} player @param {number} tick @param {number} x @param {number} y @param {number} visibility */
  function drawHealthBar(player, tick, x, y, visibility) {
    const frames = healthBarFrames(player, tick);
    if (!frames) return;
    const opacity = visibility * frames.opacity;
    const frameWidth = 1 / HEALTH_BAR_FRAMES;
    const top = y + TILE + HEALTH_BAR_GAP;
    quad(textures.healthBar, false, x, top, TILE, TILE, [0, 0, frameWidth, 1], [
      0.2,
      0.035,
      0.045,
      opacity,
    ]);
    if (frames.ghost !== frames.current) {
      quad(textures.healthBar, false, x, top, TILE, TILE, [
        frames.ghost * frameWidth,
        0,
        frameWidth,
        1,
      ], [1, 0.88, 0.88, opacity]);
    }
    if (frames.current < HEALTH_BAR_FRAMES - 1) {
      quad(textures.healthBar, false, x, top, TILE, TILE, [
        frames.current * frameWidth,
        0,
        frameWidth,
        1,
      ], [0.8, 0.13, 0.18, opacity]);
    }
  }

  /** @param {WorldFrame} frame */
  function drawStamina(
    { scene, players, opacity, snap, cameraX, cameraY, width, height },
  ) {
    const stamina = scene.staminaDisplay;
    if (!stamina || !opacity.get(scene.localId)) return;
    const local = players.find(({ player }) => player.id === scene.localId);
    if (!local) return;
    const { reserve, draining, locked } = stamina;
    const index = Math.max(
      locked ? 1 : 0,
      Math.ceil(Math.round(reserve * STAMINA_RESERVE_STEPS) / 2),
    );
    if (index === 0) return;
    const x = (local.pos.x + scene.renderOffset.x) * TILE - STAMINA_OFFSET;
    const y = (local.pos.y + scene.renderOffset.y) * TILE - STAMINA_OFFSET;
    quad(
      textures.progressSquareRotate,
      false,
      snap(x, cameraX, width),
      snap(y, cameraY, height),
      TILE,
      TILE,
      [index / STAMINA_FRAMES, 0, 1 / STAMINA_FRAMES, 1],
      locked ? STAMINA_EXHAUSTED : draining ? STAMINA_DRAIN : STAMINA_REFILL,
    );
  }

  /** @param {WebGLTexture} mask @param {number} x @param {number} y @param {[number,number,number,number]} uv @param {number} recovery @param {number} opacity */
  function drawRecoveryMask(mask, x, y, uv, recovery, opacity) {
    const drained = Math.floor(recovery * 16) / 16;
    quad(
      mask,
      false,
      x,
      y + TILE * drained,
      TILE,
      TILE * (1 - drained),
      [uv[0], uv[1] + uv[3] * drained, uv[2], uv[3] * (1 - drained)],
      [...RECOVERY_TINT, opacity * 0.55],
    );
  }

  /** @param {Frame} frame @param {{x:number,y:number,visible:number,recovery:number}} anchor */
  function drawSwordAim(frame, { x, y, visible, recovery }) {
    const { scene, snap, cameraX, cameraY, width, height } = frame;
    const aim = scene.swordAim;
    if (scene.showHitboxes || !aim?.preview) return;
    const elapsed = aim.startTick === null || recovery < 1
      ? 0
      : scene.world.tick - aim.startTick;
    const index = Math.min(
      MELEE_CHARGE_FRAMES - 1,
      Math.floor(elapsed / MELEE_CHARGE_FRAME_TICKS),
    );
    const angle = aim.octant * Math.PI / 4;
    const left = snap(x + Math.cos(angle) * SWORD_AIM_OFFSET, cameraX, width);
    const top = snap(y + Math.sin(angle) * SWORD_AIM_OFFSET, cameraY, height);
    const uv = /** @type {[number,number,number,number]} */ ([
      index / MELEE_CHARGE_FRAMES,
      0,
      1 / MELEE_CHARGE_FRAMES,
      1,
    ]);
    quad(
      textures.progressCircle,
      false,
      left,
      top,
      TILE,
      TILE,
      uv,
      timedMeleeRelease(elapsed)
        ? [...TIMED_SWING_TINT, visible * 0.5]
        : [1, 1, 1, visible * 0.5],
    );
    if (recovery < 1) {
      drawRecoveryMask(
        textures.progressCircle,
        left,
        top,
        uv,
        recovery,
        visible * 0.6,
      );
    }
  }

  /** @param {WorldFrame} frame */
  function drawHitboxes(frame) {
    const { scene, opacity } = frame;
    if (!scene.showHitboxes) return;
    const tick = scene.world.tick;
    const width = 1.5 * frame.dpr / frame.zoom;
    for (const player of Object.values(scene.world.players)) {
      const visible = opacity.get(player.id) ?? 0;
      if (visible <= 0) continue;
      const x = (player.x + 0.5) * TILE, y = (player.y + 0.5) * TILE;
      const half = (player.size ?? PLAYER_SIZE) * TILE / 2;
      worldBox(x, y, half, width, [0.36, 0.95, 1, visible]);
      if (player.health && !player.npc) {
        const hit = tick - (player.hitTick ?? -Infinity);
        worldBox(
          x,
          y,
          hurtboxHalfSize(player) * TILE,
          width,
          hit >= 0 && hit < 3
            ? [0.94, 0.72, 1, visible]
            : [0.77, 0.44, 1, visible],
        );
      }

      const swing = scene.swings?.find((entry) => entry.id === player.id);
      if (
        swing && tick >= swing.startTick && tick < swingRecoveryStart(swing)
      ) {
        const hitTick = swing.startTick + MELEE_WEAPONS[swing.kind].windup;
        if (tick === hitTick) {
          const apex = swingApex(swing);
          if (apex) {
            worldBox(
              x + apex.x * TILE,
              y + apex.y * TILE,
              SWING_APEX_MARKER_HALF,
              width,
              [1, 0.3, 0.25, visible],
            );
          }
        } else if (tick < hitTick) {
          worldOutline(
            swingOutline(swing.kind, swing.octant),
            x,
            y,
            width,
            [1, 0.72, 0.36, visible],
          );
        }
        continue;
      }
      const aim = scene.swordAim;
      if (player.id !== scene.localId || !aim || aim.startTick === null) {
        continue;
      }
      const kind = scene.heldFeed ?? heldItem(player);
      if (!MELEE_WEAPONS[kind]) continue;
      worldOutline(
        swingOutline(kind, aim.octant),
        x,
        y,
        width,
        [1, 0.86, 0.52, visible],
      );
    }
  }

  /** @param {import('../shared/melee.js').Swing} swing @param {number} tick @param {number} x @param {number} y @param {number} opacity */
  function drawSwing(swing, tick, x, y, opacity) {
    const elapsed = tick - swing.startTick - SWING_START_DELAY;
    if (elapsed < 0 || elapsed >= SWING_ANIMATION_TICKS) return;
    const frame = Math.floor(elapsed / SWING_FRAME_TICKS);
    const column = options.swingHandedness === "left-handed"
      ? SWING_FRAMES - 1 - frame
      : frame;
    const diagonal = swing.octant % 2;
    const quarterTurns = (Math.floor((swing.octant + diagonal) / 2)) % 4;
    const [dx, dy] = STREAK_OFFSETS[swing.octant];
    const scale = STREAK_SCALE * MELEE_WEAPONS[swing.kind].reach /
      MELEE_WEAPONS[STONE_SWORD].reach;
    quad(
      textures.swordSwings,
      false,
      x + dx * scale * TILE / 16,
      y + dy * scale * TILE / 16,
      TILE * scale,
      TILE * scale,
      [
        column / SWING_FRAMES,
        diagonal / 2,
        1 / SWING_FRAMES,
        0.5,
      ],
      [...(swing.timed ? TIMED_SWING_TINT : SWING_TINT), opacity],
      quarterTurns,
    );
  }

  /** @param {Frame} frame */
  function drawPickup(frame) {
    const { scene } = frame;
    // Pickup grid: dark squares with one stack each; the selector is the orange outline.
    for (const cell of scene.pickupCells ?? []) {
      quad(textures.white, false, cell.x, cell.y, cell.size, cell.size, [
        0,
        0,
        1,
        1,
      ], [0.06, 0.06, 0.08, 0.88 * cell.alpha]);
      const side = cell.size * 0.625;
      quad(
        textures.items,
        false,
        cell.x + (cell.size - side) / 2,
        cell.y + (cell.size - side) / 2,
        side,
        side,
        [0, cell.frame / ITEM_FRAMES, 1, 1 / ITEM_FRAMES],
        [1, 1, 1, cell.alpha],
      );
      if (cell.more) {
        // A small gray plus in the corner: more stacks lie below.
        const arm = cell.size * 0.26;
        const thick = Math.max(2, cell.size * 0.05);
        const cx = cell.x + cell.size - 10 - arm / 2;
        const cy = cell.y + 10 + arm / 2;
        const gray = /** @type {[number,number,number,number]} */ ([
          0.72,
          0.72,
          0.74,
          cell.alpha,
        ]);
        quad(textures.white, false, cx - arm / 2, cy - thick / 2, arm, thick, [
          0,
          0,
          1,
          1,
        ], gray);
        quad(textures.white, false, cx - thick / 2, cy - arm / 2, thick, arm, [
          0,
          0,
          1,
          1,
        ], gray);
      }
      if (cell.selected) {
        const orange = /** @type {[number,number,number,number]} */ ([
          1,
          0.38,
          0.04,
          0.95,
        ]);
        quad(
          textures.white,
          false,
          cell.x,
          cell.y,
          cell.size,
          3,
          [0, 0, 1, 1],
          orange,
        );
        quad(
          textures.white,
          false,
          cell.x,
          cell.y + cell.size - 3,
          cell.size,
          3,
          [0, 0, 1, 1],
          orange,
        );
        quad(
          textures.white,
          false,
          cell.x,
          cell.y,
          3,
          cell.size,
          [0, 0, 1, 1],
          orange,
        );
        quad(
          textures.white,
          false,
          cell.x + cell.size - 3,
          cell.y,
          3,
          cell.size,
          [0, 0, 1, 1],
          orange,
        );
      }
    }
    flush();
  }

  /** @param {WorldFrame} frame */
  function drawItemCounts(frame) {
    const {
      dpr,
      width,
      height,
      zoom,
      cameraX,
      cameraY,
      scale,
      itemTiles,
      itemNow,
    } = frame;
    for (const entry of itemTiles) {
      const stack = entry.stacks[cycleIndex(entry.stacks.length, itemNow)];
      if (!stack || stack.count < 2) continue;
      const label = String(stack.count);
      text(
        label,
        Math.round(((entry.x + 1) * TILE - cameraX) * zoom + width / 2) -
          label.length * 8 * scale - 2 * dpr,
        Math.round(((entry.y + 1) * TILE - cameraY) * zoom + height / 2) -
          16 * scale - 2 * dpr,
        scale,
      );
    }
  }

  /** @param {WorldFrame} frame */
  function drawPickupCounts(frame) {
    const { scene, dpr, width, height, zoom, cameraX, cameraY, scale } = frame;
    for (const cell of scene.pickupCells ?? []) {
      if (cell.count < 2 || cell.alpha < 1) continue;
      const label = String(cell.count);
      text(
        label,
        Math.round((cell.x + cell.size - cameraX) * zoom + width / 2) -
          label.length * 8 * scale - 4 * dpr,
        Math.round((cell.y + cell.size - cameraY) * zoom + height / 2) -
          16 * scale - 2 * dpr,
        scale,
      );
    }
  }

  /** @param {WorldFrame} frame */
  function drawPlayerNames(frame) {
    const {
      scene,
      dpr,
      width,
      height,
      zoom,
      cameraX,
      cameraY,
      scale,
      players,
      opacity,
    } = frame;
    for (const { player, pos } of players) {
      const visible = opacity.get(player.id) ?? 0;
      if (visible <= 0 || player.monster) continue;
      const offset = player.id === scene.localId
        ? scene.renderOffset
        : { x: 0, y: 0, z: 0 };
      const sx = Math.round(
        ((pos.x + offset.x) * TILE - cameraX) * zoom +
          width / 2,
      ) + TILE / 2 * zoom;
      const sy = Math.round(
        ((pos.y + offset.y) * TILE - cameraY) * zoom +
          height / 2,
      );
      if (player.name) {
        text(
          player.name,
          sx - player.name.length * 4 * scale,
          sy + TILE * zoom + 4 * dpr,
          scale,
          [0.95, 0.9, 0.78, visible],
        );
      }
    }
  }

  /** @param {WorldFrame} frame */
  function prepareChat(frame) {
    const { scene, players, opacity } = frame;
    const local = scene.world.players[scene.localId];
    const now = performance.now();
    const chat = scene.chatFeed.filter((record) =>
      record.expiresAt === undefined || performance.now() < record.expiresAt
    );
    if (local && !chat.some((record) => record.id === local.id)) {
      // The local echo follows the feed's rules: queued text stays hidden.
      echoFeed = receiveChat(
        echoFeed,
        chatView(scene.world, local.id, new Map()).filter((record) =>
          record.id === local.id
        ),
        scene.world.tick,
        now,
      );
      chat.push(...echoFeed);
    } else echoFeed = [];
    /** @type {Map<string,import('../shared/world.js').Tile>} */
    const positions = new Map();
    // A bubble follows the drawn sprite only while it is seen; a hidden
    // speaker's sprite keeps its last seen spot, but its chat record moves.
    for (const entry of players) {
      if ((opacity.get(entry.player.id) ?? 0) > 0) {
        positions.set(entry.player.id, entry.pos);
      }
    }
    const listener = local ?? { x: 0, y: 0, z: scene.viewZ };
    return { chat, now, positions, listener };
  }

  /** @typedef {NonNullable<ReturnType<typeof bubbleCandidate>>} BubbleCandidate */
  /** @param {ChatFrame} frame @param {import('../shared/chat.js').DisplayChatRecord} record */
  function bubbleCandidate(frame, record) {
    const {
      dpr,
      width,
      height,
      zoom,
      cameraX,
      cameraY,
      bubbleScale,
      now,
      positions,
      listener,
    } = frame;
    const pos = positions.get(record.id) ?? record;
    const sx = ((pos.x + 0.5) * TILE - cameraX) * zoom + width / 2;
    const sy = (pos.y * TILE - cameraY) * zoom + height / 2;
    const level = record.z - listener.z;
    const lines = liveBubbleItems(record, now);
    if (!lines.length && !record.text && !record.talking) return null;
    const contents = lines.length
      ? lines.map((line) => line.text)
      : [record.text ?? ":0"];
    const shown = lines.length
      ? lines.map((line) =>
        line.startAt === undefined ? line.text : line.text.slice(
          0,
          revealedLength(
            scheduleFor(record.id, line.text),
            line.text,
            now - line.startAt,
          ),
        )
      )
      : contents;
    const direction = bubbleDirection(sx, sy, width, height);
    const maxChars = Math.max(
      2,
      Math.floor((width - 32 * dpr) / (8 * bubbleScale)) - 2,
    );
    const prefix = `${direction}${direction ? " " : ""}${
      level ? `  ${Math.abs(level)} ` : ""
    }`;
    // The bubble keeps its final size while the text fills it.
    const fullRows = contents.map((content) =>
      `${prefix}${content}`.slice(0, maxChars)
    );
    const rows = shown.map((content) =>
      `${prefix}${content}`.slice(0, maxChars)
    );
    const w = Math.min(
      width - 16 * dpr,
      (Math.max(...fullRows.map((row) => row.length)) * 8 + 16) *
        bubbleScale,
    );
    const h = (rows.length * 22 - 2) * bubbleScale;
    const rawX = sx - w / 2;
    const rawY = sy - 28 * bubbleScale - (rows.length - 1) * 22 * bubbleScale;
    const x = Math.max(8 * dpr, Math.min(width - w - 8 * dpr, rawX));
    const y = Math.max(8 * dpr, Math.min(height - h - 2 * bubbleScale, rawY));
    return {
      record,
      rows,
      x,
      y,
      w,
      h,
      direction,
      level,
      distance: Math.hypot(record.x - listener.x, record.y - listener.y),
    };
  }

  /** @param {number} sx @param {number} sy @param {number} width @param {number} height */
  function bubbleDirection(sx, sy, width, height) {
    if (sx < 0) return "<";
    if (sx > width) return ">";
    if (sy < 0) return "^";
    if (sy > height) return "v";
    return "";
  }

  /** @param {BubbleCandidate[]} candidates */
  function bubbleGroups(candidates) {
    /** @type {BubbleCandidate[][]} */
    const groups = [];
    for (const candidate of candidates) {
      const group = groups.find((items) =>
        items.some((item) =>
          candidate.direction
            ? item.direction === candidate.direction
            : !item.direction && candidate.x < item.x + item.w &&
              candidate.x + candidate.w > item.x &&
              candidate.y < item.y + item.h &&
              candidate.y + candidate.h > item.y
        )
      );
      if (group) group.push(candidate);
      else groups.push([candidate]);
    }
    return groups;
  }

  /** @param {ChatFrame} frame @param {BubbleCandidate[]} group */
  function drawBubbleGroup(frame, group) {
    const { dpr, height, bubbleScale } = frame;
    let offset = 0;
    for (const candidate of group.slice(0, 3)) {
      const top = Math.max(
        8 * dpr,
        Math.min(
          height - candidate.h - 2 * bubbleScale,
          candidate.y + offset,
        ),
      );
      offset += candidate.h + 2 * bubbleScale;
      drawBubbleRows(candidate, top, bubbleScale);
    }
    if (group.length > 3) {
      const item = group[0];
      text(
        `+${group.length - 3}`,
        item.x,
        Math.min(height - 18 * bubbleScale, item.y + offset),
        bubbleScale,
        [1, 0.58, 0.2, 1],
      );
    }
  }

  /** @param {BubbleCandidate} candidate @param {number} top @param {number} bubbleScale */
  function drawBubbleRows(candidate, top, bubbleScale) {
    for (const [index, row] of candidate.rows.entries()) {
      const y = top + index * 22 * bubbleScale;
      rect(candidate.x, y, candidate.w, 20 * bubbleScale, [
        0.06,
        0.06,
        0.06,
        0.85,
      ]);
      text(
        row,
        candidate.x + 8 * bubbleScale,
        y + 2 * bubbleScale,
        bubbleScale,
      );
      if (candidate.level) {
        const arrowX = candidate.x +
          (candidate.direction ? 24 : 8) * bubbleScale;
        const arrowY = y + 5 * bubbleScale;
        const gold =
          /** @type {[number,number,number,number]} */ ([1, 0.78, 0.37, 1]);
        rect(
          arrowX + 2 * bubbleScale,
          arrowY + 2 * bubbleScale,
          bubbleScale,
          8 * bubbleScale,
          gold,
        );
        for (let n = 0; n < 3; n++) {
          rect(
            arrowX + n * 2 * bubbleScale,
            arrowY +
              (candidate.level > 0 ? n * 2 : 6 - n * 2) * bubbleScale,
            2 * bubbleScale,
            2 * bubbleScale,
            gold,
          );
        }
      }
    }
  }

  /** @param {ChatFrame} frame */
  function drawBubbles(frame) {
    const candidates = frame.chat.map((record) =>
      bubbleCandidate(frame, record)
    )
      .filter((candidate) => candidate !== null)
      .sort((a, b) =>
        a.distance - b.distance || a.record.id.localeCompare(b.record.id)
      );
    for (const group of bubbleGroups(candidates)) drawBubbleGroup(frame, group);
  }

  /** @param {ChatFrame} frame */
  function drawThoughts(frame) {
    const { width, height, zoom, cameraX, cameraY, chat, now, positions } =
      frame;
    // The thought icon sits beside the upper left of the head, not above it.
    const iconUnit = TILE * zoom / 32;
    for (const record of chat) {
      if (!record.typing && !record.queued) continue;
      const pos = positions.get(record.id) ?? record;
      const sx = ((pos.x + 0.5) * TILE - cameraX) * zoom + width / 2;
      const sy = (pos.y * TILE - cameraY) * zoom + height / 2;
      const x = sx - 20 * iconUnit;
      const y = sy - 1 * iconUnit;
      if (x < -16 * iconUnit || x > width || y < -12 * iconUnit || y > height) {
        continue;
      }
      thoughtIcon(x, y, iconUnit, now);
    }
  }
  /** Draw the ordered passes of one frame. @param {Scene} scene @param {number} alpha */
  function draw(scene, alpha) {
    const frame = createFrame(scene, alpha);
    const { dpr, width, height, cameraX, cameraY, zoom } = frame;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.106, 0.109, 0.122, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.uniform2f(locationSize, width, height);
    if (!loaded) {
      drawInterface(scene, dpr);
      return;
    }
    gl.uniform2f(locationCamera, cameraX, cameraY);
    gl.uniform1f(locationZoom, zoom);
    drawTerrain(frame);
    drawMining(frame);
    const players = scene.presentation.sightEntries(
      Object.values(scene.world.players),
      scene.localId,
      scene.viewMode,
      scene.visibility,
      scene.world.tick + alpha,
    );
    drawTerrainParticles(frame, players);
    const tileAim = visibleTileAim(frame);
    if (tileAim?.place) drawPlacementPreview(tileAim);
    const drops = drawDrops(frame);
    const entities = drawSprites(frame, players);
    if (tileAim?.opacity) {
      quad(
        textures.progressSquare,
        false,
        tileAim.x * TILE,
        tileAim.y * TILE,
        TILE,
        TILE,
        [0, 0, 1, 1],
        [1, 1, 1, tileAim.opacity],
      );
    }
    const worldFrame = { ...frame, ...drops, ...entities };
    drawPickup(frame);
    drawItemCounts(worldFrame);
    drawPickupCounts(worldFrame);
    drawPlayerNames(worldFrame);
    drawHitboxes(worldFrame);
    const chatFrame = { ...worldFrame, ...prepareChat(worldFrame) };
    drawBubbles(chatFrame);
    drawThoughts(chatFrame);
    drawStamina(worldFrame);
    if (tileAim?.label) drawTileLabel(frame, tileAim);
    drawInterface(scene, dpr);
    if (frame.hitFlash > 0) {
      rect(0, 0, width, height, [0.96, 0.035, 0.02, frame.hitFlash]);
    }
    flush();
  }

  const renderer = {
    render,
    ready,
    setArrowPalette,
    terrainPalette() {
      return terrainAtlas?.shades.map(
        /** @returns {import("./terrain-palette.js").Shade} */ (
          [r, g, b],
        ) => [r, g, b],
      );
    },
    /** @param {import("./terrain-palette.js").Shade[]} palette @param {number} frame */
    terrainPalettePreview(palette, frame) {
      return terrainAtlas && previewStone(terrainAtlas, palette, frame);
    },
    applyTerrainPalette: uploadTerrainPalette,
    /** What the last `render` drew. @type {RenderStats} */
    stats: { tiles: 0, quads: 0, miningChips: 0, sprintChips: 0 },
    /** The image to draw as the join QR code, or null to remove it. @param {TexImageSource|null} source */
    setQr(source) {
      if (qrTexture) gl.deleteTexture(qrTexture);
      qrTexture = source ? texture(gl, source) : null;
    },
  };
  return renderer;
}
