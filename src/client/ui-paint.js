// @ts-check

import { CHAT_LIMIT, TERMINAL_CAPTION_ROWS } from "./ui-kit.js";

/**
 * Draws a UI layout through a painter. The painter works in CSS pixels and
 * hands the drawing to `render.js`, so the UI uses the one draw path: the same
 * textured quads and bitmap font as the world.
 */

/** @typedef {[number,number,number,number]} Color */
/** @typedef {import('./ui-types.js').UiLayout} UiLayout */
/** @typedef {import("./ui-types.js").Rect} Rect */
/** @typedef {import('./ui-types.js').UiElement} UiElement */

/**
 * What `render.js` gives the UI. Sizes are CSS pixels; `scale` is CSS pixels
 * per font pixel.
 * @typedef {object} Painter
 * @property {(x:number,y:number,w:number,h:number,color:Color)=>void} rect
 * @property {(text:string,x:number,y:number,scale:number,color:Color)=>void} text
 * @property {(kind:string,x:number,y:number,size:number,alpha:number)=>void} item
 * @property {(x:number,y:number,size:number)=>void} qr
 * @property {(x:number,y:number,size:number,octant:number|null,square:boolean)=>void} touchGuide
 */

/** @typedef {import('./ui-types.js').DrawState} DrawState */

/** The touch sticks and round buttons draw at this opacity, so the world shows through. */
const CONTROL_OPACITY = 0.6;

/**
 * A painter that draws everything at `alpha` times its own opacity.
 * @param {Painter} paint @param {number} alpha @returns {Painter}
 */
function faded(paint, alpha) {
  /** @param {Color} color @returns {Color} */
  const fade = ([r, g, b, a]) => [r, g, b, a * alpha];
  return {
    rect: (x, y, w, h, color) => paint.rect(x, y, w, h, fade(color)),
    text: (text, x, y, scale, color) =>
      paint.text(text, x, y, scale, fade(color)),
    item: (kind, x, y, size, a) => paint.item(kind, x, y, size, a * alpha),
    qr: paint.qr,
    touchGuide: paint.touchGuide,
  };
}

/** @param {number} hex @param {number} [alpha] @returns {Color} */
const rgb = (hex, alpha = 1) => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
  alpha,
];

/** Named colors, as the CSS had them. @type {Record<string,Color>} */
const PALETTE = {
  cream: rgb(0xf3e7c9),
  lavender: rgb(0xc6a0ff),
  mint: rgb(0x7ee6bd),
  terminal: rgb(0x1e2024),
  gold: rgb(0xffdb8f),
  amber: rgb(0xe4a34a),
  dim: rgb(0x9b9486),
  blue: rgb(0x9ec7e8),
  price: rgb(0xf2c14e),
  orange: rgb(0xff610a),
  white: rgb(0xffffff),
  ink: rgb(0x282b2f),
  panel: rgb(0x1e2024, 0.95),
  panelEdge: rgb(0x706958),
  button: rgb(0x333438),
  buttonOn: rgb(0x3a3426),
  slot: rgb(0x2a2d31),
  slotEdge: rgb(0x4a4d52),
  held: rgb(0x3a3426),
  heldEdge: rgb(0x8f8466),
  shadow: rgb(0x111315),
  backdrop: rgb(0x0d0d0d, 0.75),
  night: rgb(0x17191c),
};

/** Pixel icons: rows of a square grid, "#" is set. @type {Record<string,readonly string[]>} */
const BITMAPS = {
  x: [
    "##.....##",
    ".##...##.",
    "..##.##..",
    "...###...",
    "..##.##..",
    ".##...##.",
    "##.....##",
  ],
  fullscreen: [
    "####....####",
    "#..........#",
    "#..........#",
    "#..........#",
    "............",
    "............",
    "............",
    "............",
    "#..........#",
    "#..........#",
    "#..........#",
    "####....####",
  ],
  bag: [
    "...######...",
    "...#....#...",
    "...#....#...",
    "..########..",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    ".##########.",
    "..########..",
  ],
  // The chat button: a still speech bubble with three dots and a tail.
  chat: [
    ".##########.",
    "#..........#",
    "#..........#",
    "#.##.##.##.#",
    "#.##.##.##.#",
    "#..........#",
    "#..........#",
    ".###.######.",
    "...#.#......",
    "...##.......",
    "...#........",
    "............",
  ],
  sprint: [
    "#.....#.....",
    "##....##....",
    ".##....##...",
    "..##....##..",
    "...##....##.",
    "....##....##",
    "...##....##.",
    "..##....##..",
    ".##....##...",
    "##....##....",
    "#.....#.....",
  ],
  lock: [
    "..###..",
    ".#...#.",
    ".#...#.",
    "#######",
    "###.###",
    "###.###",
    "#######",
  ],
};

/**
 * A pixel icon centered in a box, drawn with runs of rectangles.
 * @param {Painter} paint @param {string} name @param {number} cx @param {number} cy
 * @param {number} size the icon's width in CSS pixels @param {Color} color
 */
function bitmap(paint, name, cx, cy, size, color) {
  const rows = BITMAPS[name];
  if (!rows) return;
  const width = rows[0].length;
  const cell = size / width;
  const x0 = cx - size / 2;
  const y0 = cy - (rows.length * cell) / 2;
  for (const [row, bits] of rows.entries()) {
    let start = -1;
    for (let col = 0; col <= width; col++) {
      const set = col < width && bits[col] === "#";
      if (set && start < 0) start = col;
      if (!set && start >= 0) {
        paint.rect(
          x0 + start * cell,
          y0 + row * cell,
          (col - start) * cell,
          cell,
          color,
        );
        start = -1;
      }
    }
  }
}

/**
 * A pixel-art disc: rows of whole cells.
 * @param {Painter} paint @param {number} cx @param {number} cy @param {number} r
 * @param {Color} color @param {number} cell
 */
function disc(paint, cx, cy, r, color, cell) {
  for (let dy = -r; dy < r; dy += cell) {
    const mid = Math.abs(dy + cell / 2);
    const half = Math.round(Math.sqrt(Math.max(0, r * r - mid * mid)) / cell) *
      cell;
    if (half > 0) paint.rect(cx - half, cy + dy, 2 * half, cell, color);
  }
}

/** A square outline. @param {Painter} paint @param {import('./ui-types.js').Rect} rect @param {number} width @param {Color} color */
function outline(paint, rect, width, color) {
  const { x, y, w, h } = rect;
  paint.rect(x, y, w, width, color);
  paint.rect(x, y + h - width, w, width, color);
  paint.rect(x, y + width, width, h - 2 * width, color);
  paint.rect(x + w - width, y + width, width, h - 2 * width, color);
}

/**
 * A framed box.
 * @param {Painter} paint @param {import('./ui-types.js').Rect} rect @param {number} width
 * @param {Color} edge @param {Color} fill
 */
function framed(paint, rect, width, edge, fill) {
  paint.rect(rect.x, rect.y, rect.w, rect.h, fill);
  outline(paint, rect, width, edge);
}

/** The width of a text in CSS pixels. @param {string} text @param {number} scale */
const textWidth = (text, scale) => text.length * 8 * scale;

/**
 * Text placed by alignment in a box, one line per "\n".
 * @param {Painter} paint @param {UiElement} element @param {number} ts @param {Color} color
 */
function lines(paint, element, ts, color) {
  const scale = element.scale ?? ts;
  const pitch = 20 * ts;
  const { rect } = element;
  for (const [index, line] of (element.text ?? "").split("\n").entries()) {
    const w = textWidth(line, scale);
    const x = element.align === "center"
      ? rect.x + (rect.w - w) / 2
      : element.align === "right"
      ? rect.x + rect.w - w
      : rect.x + (element.on ? 6 * ts : 0);
    paint.text(
      line,
      x,
      rect.y + index * pitch + (element.on ? ts : 0),
      scale,
      color,
    );
  }
}

/**
 * Draw the whole layout.
 * @param {Painter} paint @param {UiLayout} layout @param {DrawState} state
 */
/** @typedef {{paint:Painter,element:UiElement,rect:import('./ui-types.js').Rect,ts:number,bw:number,state:DrawState,color:Color,down:boolean}} ElementPaint */
/** @type {Partial<Record<UiElement["kind"],(ctx:ElementPaint)=>void>>} */
const ELEMENT_PAINTERS = {
  scrim: paintScrim,
  panel: paintPanel,
  terminal: paintTerminal,
  caption: paintCaption,
  text: paintText,
  line: paintLine,
  button: paintButton,
  round: paintRound,
  stick: paintStick,
  action: paintAction,
  slot: paintSlot,
  hotbar: paintHotbar,
  row: paintRow,
  "trade-row": paintTradeRow,
  icon: paintIcon,
  key: paintKey,
  chatbar: paintChatbar,
  image: paintImage,
};

/** @param {ElementPaint} ctx */
function paintScrim(ctx) {
  const { paint, element, rect, ts } = ctx;
  if (element.id === "loading") {
    paint.rect(rect.x, rect.y, rect.w, rect.h, PALETTE.night);
    const text = element.text ?? "";
    paint.text(
      text,
      rect.x + (rect.w - textWidth(text, 2 * ts)) / 2,
      rect.y + rect.h / 2 - 16 * ts,
      2 * ts,
      PALETTE.cream,
    );
  } else paint.rect(rect.x, rect.y, rect.w, rect.h, rgb(0, 0.55));
}

/** @param {ElementPaint} ctx */
function paintPanel(ctx) {
  const { paint, element, rect, bw } = ctx;
  framed(
    paint,
    rect,
    bw,
    PALETTE.panelEdge,
    element.color === "white" ? PALETTE.white : PALETTE.panel,
  );
}

// The font atlas places the dash on row 8 and uses two-pixel stems.
const CAPTION_DASH_ROW = 8;
const TERMINAL_STROKE = 2;

/** @param {ElementPaint} ctx */
function paintTerminal({ paint, element, rect, ts }) {
  const { x, y, w, h } = rect;
  const scale = element.scale ?? ts;
  const stroke = TERMINAL_STROKE * scale;
  const captionH = TERMINAL_CAPTION_ROWS * scale;
  const top = (captionH - 16 * scale) / 2 + CAPTION_DASH_ROW * scale;
  const bottom = h - captionH + top;
  paint.rect(x, y, w, h, PALETTE.terminal);
  outline(
    paint,
    { x: x + 8, y: y + top, w: w - 16, h: bottom - top + stroke },
    stroke,
    PALETTE.lavender,
  );
}

/** @param {ElementPaint} ctx */
function paintCaption({ paint, element, rect, ts, color }) {
  const scale = element.scale ?? ts;
  const text = element.text ?? "";
  const x = rect.x + (rect.w - textWidth(text, scale)) / 2;
  const y = rect.y + (rect.h - 16 * scale) / 2;
  paint.rect(rect.x, rect.y, rect.w, rect.h, PALETTE.terminal);
  let cursor = x;
  for (const [index, part] of text.split("-").entries()) {
    if (index) {
      paint.rect(
        cursor,
        y + CAPTION_DASH_ROW * scale,
        7 * scale,
        TERMINAL_STROKE * scale,
        color,
      );
      cursor += 8 * scale;
    }
    if (part) paint.text(part, cursor, y, scale, color);
    cursor += textWidth(part, scale);
  }
}

/** @param {ElementPaint} ctx */
function paintText(ctx) {
  const { paint, element, rect, ts, bw, color } = ctx;
  if (element.on) {
    framed(
      paint,
      rect,
      bw,
      element.id === "panel:diagnostics" ? PALETTE.panelEdge : PALETTE.backdrop,
      PALETTE.backdrop,
    );
  }
  lines(paint, element, ts, color);
}

/** @param {ElementPaint} ctx */
function paintLine(ctx) {
  const { paint, element, rect, ts, color } = ctx;
  const text = element.text ?? "";
  const speaker = Math.min(element.speaker ?? 0, text.length);
  if (speaker) {
    paint.text(text.slice(0, speaker), rect.x, rect.y, ts, PALETTE.blue);
  }
  paint.text(
    text.slice(speaker),
    rect.x + speaker * 8 * ts,
    rect.y,
    ts,
    color,
  );
}

/** @param {ElementPaint} ctx */
function paintButton(ctx) {
  const { paint, element, rect, ts, bw, down } = ctx;
  if (element.glyph === "sprint") return paintSprint(ctx);
  const edge = element.on ? PALETTE.orange : PALETTE.panelEdge;
  const fill = down
    ? rgb(0x4a4d54)
    : element.on
    ? PALETTE.buttonOn
    : PALETTE.button;
  framed(paint, rect, bw, edge, fill);
  if (element.sel) outline(paint, rect, 3 * bw, PALETTE.orange);
  if (element.glyph) {
    bitmap(
      paint,
      element.glyph,
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
      Math.min(rect.w, rect.h) * 0.4,
      PALETTE.cream,
    );
  } else if (element.text) {
    const w = textWidth(element.text, ts);
    const x = element.align === "left"
      ? rect.x + 10 * ts
      : rect.x + (rect.w - w) / 2;
    paint.text(
      element.text,
      x,
      rect.y + (rect.h - 16 * ts) / 2,
      ts,
      element.on ? PALETTE.amber : PALETTE.cream,
    );
  }
}

/** @param {ElementPaint} ctx */
function paintRound(ctx) {
  paintButton(ctx);
}

/** @param {ElementPaint} ctx */
function paintStick(ctx) {
  const { paint, element, ts, state } = ctx;
  drawStick(
    faded(paint, CONTROL_OPACITY),
    element,
    ts,
    element.id === "stick:move" ? state.sticks.move : state.sticks.look,
  );
}

/** @param {ElementPaint} ctx */
function paintAction({ paint, element, state, down, ts }) {
  const r = element.r ?? 0;
  const guide = state.touchActionGuide;
  if (guide) {
    paint.touchGuide(guide.x, guide.y, 2 * r, guide.octant, guide.square);
  } else if (!down) {
    drawIdleControl(faded(paint, CONTROL_OPACITY), element, ts);
  }
}

/** @param {ElementPaint} ctx */
function paintSlot(ctx) {
  const { paint, element, rect, ts, bw } = ctx;
  framed(
    paint,
    rect,
    bw,
    element.held ? PALETTE.heldEdge : PALETTE.slotEdge,
    element.held ? PALETTE.held : PALETTE.slot,
  );
  if (element.on) {
    const inset = element.held ? 2 * bw : bw;
    outline(
      paint,
      {
        x: rect.x + inset,
        y: rect.y + inset,
        w: rect.w - 2 * inset,
        h: rect.h - 2 * inset,
      },
      2 * bw,
      PALETTE.orange,
    );
  }
  const size = 16 * Math.max(1, Math.min(4, Math.floor((rect.w - 6) / 16)));
  if (element.item) {
    paint.item(
      element.item,
      rect.x + (rect.w - size) / 2,
      rect.y + (rect.h - size) / 2,
      size,
      1,
    );
  }
  const label = element.text ??
    ((element.count ?? 0) > 1 ? String(element.count) : "");
  if (label) {
    const scale = Math.max(
      1,
      Math.min(ts, Math.floor((rect.w - 4) / (8 * label.length))),
    );
    const width = textWidth(label, scale);
    const x = rect.x + rect.w - width - 3;
    const y = rect.y + rect.h - 16 * scale - 2;
    paint.rect(x, y + 2, width, 14 * scale, PALETTE.shadow);
    paint.text(label, x, y, scale, PALETTE.cream);
  }
}

/** @param {ElementPaint} ctx */
function paintRow(ctx) {
  const { paint, element, rect, ts, bw } = ctx;
  const edge = element.on ? PALETTE.orange : PALETTE.slotEdge;
  const alpha = element.dim ? 0.4 : 1;
  framed(
    paint,
    rect,
    bw,
    [edge[0], edge[1], edge[2], alpha],
    element.on ? rgb(0x3a2f26) : rgb(0x2a2c30, alpha),
  );
  if (element.on) {
    outline(
      paint,
      {
        x: rect.x + bw,
        y: rect.y + bw,
        w: rect.w - 2 * bw,
        h: rect.h - 2 * bw,
      },
      bw,
      PALETTE.orange,
    );
  }
  let x = rect.x + 8 * ts;
  const textY = rect.y + (rect.h - 16 * ts) / 2;
  if (element.item) {
    const size = 32 * ts;
    paint.item(
      element.item,
      x,
      rect.y + (rect.h - size) / 2,
      size,
      alpha,
    );
    x += size + 8 * ts;
  }
  const dim = (
    /** @type {Color} */ c,
  ) => /** @type {Color} */ ([c[0], c[1], c[2], alpha]);
  paint.text(element.text ?? "", x, textY, ts, dim(PALETTE.cream));
  const price = element.sub ?? "";
  const priceX = rect.x + rect.w - 8 * ts - textWidth(price, ts);
  paint.text(price, priceX, textY, ts, dim(PALETTE.price));
  const count = element.sub2 ?? "";
  paint.text(
    count,
    rect.x + rect.w - 8 * ts - 10 * 8 * ts - 8 * ts -
      textWidth(count, ts),
    textY,
    ts,
    dim(PALETTE.blue),
  );
}

/** @param {ElementPaint} ctx */
function paintTradeRow({ paint, element, rect, ts, bw }) {
  const padding = 6 * ts;
  const size = rect.h >= 58 ? 48 : 32;
  const fill = element.on
    ? PALETTE.held
    : element.held
    ? rgb(0x233b35)
    : rgb(0x292937);
  paint.rect(rect.x, rect.y, rect.w, rect.h, fill);
  if (element.on) outline(paint, rect, bw * 2, PALETTE.orange);
  if (element.item) {
    paint.item(
      element.item,
      rect.x + padding,
      rect.y + (rect.h - size) / 2,
      size,
      1,
    );
  }
  const x = rect.x + size + 2 * padding;
  const name = element.text ?? "";
  const nameScale = Math.min(
    ts,
    Math.max(1, Math.floor((rect.w - size - 3 * padding) / (name.length * 8))),
  );
  const text = name.slice(
    0,
    Math.floor((rect.x + rect.w - x - padding) / (8 * nameScale)),
  );
  const count = element.sub2 ?? "";
  const price = element.sub ?? "";
  const amountScale =
    textWidth(count + price, ts) + padding <= rect.x + rect.w - x ? ts : 1;
  const y = rect.y + rect.h / 2;
  const priceX = rect.x + rect.w - padding - textWidth(price, amountScale);
  paint.text(text, x, y - 16 * nameScale, nameScale, PALETTE.cream);
  paint.text(
    count,
    Math.min(x, priceX - 3 - textWidth(count, amountScale)),
    y,
    amountScale,
    element.held ? PALETTE.mint : PALETTE.dim,
  );
  paint.text(price, priceX, y, amountScale, PALETTE.gold);
}

/** @param {ElementPaint} ctx */
function paintIcon(ctx) {
  const { paint, element, rect, ts, bw, down } = ctx;
  framed(
    paint,
    rect,
    bw,
    element.on ? PALETTE.orange : PALETTE.panelEdge,
    down ? PALETTE.buttonOn : PALETTE.panel,
  );
  const size = Math.min(
    32 * ts,
    Math.max(16, Math.floor((rect.w - 8) / 16) * 16),
  );
  if (element.item) {
    paint.item(
      element.item,
      rect.x + (rect.w - size) / 2,
      rect.y + (rect.h - size) / 2,
      size,
      1,
    );
  }
}

/** @param {ElementPaint} ctx */
function paintKey(ctx) {
  const { paint, element, rect, ts, bw, down } = ctx;
  const edge = element.on ? PALETTE.orange : PALETTE.panelEdge;
  const fill = down
    ? rgb(0xa8641c)
    : element.on
    ? PALETTE.buttonOn
    : element.text && element.text.length > 1
    ? rgb(0x2c2f33)
    : PALETTE.button;
  framed(paint, rect, bw, down ? PALETTE.amber : edge, fill);
  const label = element.text ?? "";
  const big = label.length === 1 && rect.h >= 34 * ts;
  const scale = big ? 2 * ts : ts;
  paint.text(
    label,
    rect.x + (rect.w - textWidth(label, scale)) / 2,
    rect.y + (rect.h - 16 * scale) / 2,
    scale,
    down ? PALETTE.white : element.on ? PALETTE.amber : PALETTE.cream,
  );
}

/** @param {ElementPaint} ctx */
function paintChatbar(ctx) {
  const { paint, element, rect, ts, bw, state } = ctx;
  framed(paint, rect, bw, PALETTE.panelEdge, rgb(0x101010, 0.92));
  const draft = element.text ?? "";
  const caret = Math.floor(state.now / 500) % 2 === 0 ? "_" : " ";
  const columns = Math.max(
    4,
    Math.floor((rect.w - 16 * ts) / (8 * ts)) - 8,
  );
  const shown = draft.length > columns
    ? `...${draft.slice(-(columns - 3))}`
    : draft;
  const y = rect.y + (rect.h - 16 * ts) / 2;
  paint.text(`> ${shown}${caret}`, rect.x + 8 * ts, y, ts, PALETTE.cream);
  const remaining = CHAT_LIMIT - (element.count ?? 0);
  const count = remaining < 40
    ? `${remaining} left`
    : `${element.count ?? 0}/${CHAT_LIMIT}`;
  paint.text(
    count,
    rect.x + rect.w - 8 * ts - textWidth(count, ts),
    y,
    ts,
    (element.count ?? 0) >= CHAT_LIMIT ? PALETTE.orange : PALETTE.dim,
  );
}

/** @param {ElementPaint} ctx */
function paintImage(ctx) {
  const { paint, rect } = ctx;
  paint.qr(rect.x, rect.y, rect.w);
}

/** Draw the whole layout. @param {Painter} paint @param {UiLayout} layout @param {DrawState} state */
export function drawUi(paint, layout, state) {
  const { ts } = layout;
  const bw = Math.max(1, ts);
  for (const element of layout.elements) {
    const { rect } = element;
    const color = PALETTE[element.color ?? "cream"] ?? PALETTE.cream;
    const down = state.pressed.has(element.id);
    ELEMENT_PAINTERS[element.kind]?.({
      paint,
      element,
      rect,
      ts,
      bw,
      state,
      color,
      down,
    });
  }
}

/** @param {Painter} paint @param {Rect} rect @param {number} bw @param {number} fraction @param {Color} color */
function verticalFill(paint, { x, y, w, h }, bw, fraction, color) {
  const height = (h - 2 * bw) * Math.max(0, Math.min(1, fraction));
  if (height > 0) {
    paint.rect(x + bw, y + h - bw - height, w - 2 * bw, height, color);
  }
}

/** @param {ElementPaint} ctx */
function paintHotbar({ paint, element, rect, bw }) {
  const { x, y, w, h } = rect;
  framed(
    paint,
    rect,
    bw,
    element.on ? PALETTE.gold : PALETTE.panelEdge,
    PALETTE.button,
  );
  verticalFill(paint, rect, bw, element.fill ?? 0, rgb(0x75757a));
  if (element.item) {
    const size = Math.min(w, h) * 0.66;
    paint.item(
      element.item,
      x + (w - size) / 2,
      y + (h - size) / 2,
      size,
      element.dim || element.fill !== undefined ? 0.5 : 1,
    );
  }
  if (element.text && w >= 28) {
    paint.text(element.text, x + bw + 2, y + bw + 1, 1, PALETTE.cream);
  }
}

/** @param {ElementPaint} ctx */
function paintSprint({ paint, element, rect, bw }) {
  const { x, y, w, h } = rect;
  const edge = element.locked ? PALETTE.gold : PALETTE.panelEdge;
  framed(paint, rect, bw, edge, PALETTE.button);
  const arrows = element.recovering
    ? rgb(0x54544e)
    : element.on
    ? rgb(0x62d683)
    : PALETTE.cream;
  bitmap(paint, "sprint", x + w / 2, y + h / 2, Math.min(w, h) * 0.43, arrows);
  if (element.locked) {
    bitmap(
      paint,
      "lock",
      x + w * 0.8,
      y + h * 0.2,
      Math.min(w, h) * 0.21,
      PALETTE.gold,
    );
  }
}

/**
 * A stick: the base, eight octant guides, the dead zone ring, and the knob.
 * @param {Painter} paint @param {UiElement} element @param {number} ts
 * @param {import("./ui-types.js").Knob} knob
 */
function drawStick(paint, element, ts, knob) {
  if (element.floating && !knob.active) {
    drawIdleControl(paint, element, ts);
    return;
  }
  const cx = knob.originX ?? element.cx ?? 0;
  const cy = knob.originY ?? element.cy ?? 0;
  const r = element.r ?? 0;
  const cell = Math.max(1, 2 * ts);
  disc(paint, cx, cy, r, rgb(0x484d53), cell);
  disc(paint, cx, cy, r - cell, rgb(0x292c30), cell);
  const dead = Math.max(20, r * 0.24);
  const dot = Math.max(1, 2 * ts);
  const guide = rgb(0x9198a0, 0.55);
  // Guides run along the borders between octants.
  for (let n = 0; n < 8; n++) {
    const angle = Math.PI / 8 + n * Math.PI / 4;
    for (let d = dead + 8 * ts; d < r - 4 * ts; d += 7 * ts) {
      paint.rect(
        cx + Math.cos(angle) * d - dot / 2,
        cy + Math.sin(angle) * d - dot / 2,
        dot,
        dot,
        guide,
      );
    }
  }
  const dash = rgb(0xa0a6ad);
  for (let n = 0; n < 24; n++) {
    const angle = n * Math.PI / 12;
    paint.rect(
      cx + Math.cos(angle) * dead - dot / 2,
      cy + Math.sin(angle) * dead - dot / 2,
      dot,
      dot,
      dash,
    );
  }
  const kx = cx + knob.x;
  const ky = cy + knob.y;
  const kr = r * 0.24;
  const ring = knob.active ? PALETTE.white : rgb(0xf4f5f6);
  if (knob.active) disc(paint, kx, ky, kr, rgb(0xffffff, 0.14), cell);
  for (let n = 0; n < 20; n++) {
    const angle = n * Math.PI / 10;
    paint.rect(
      kx + Math.cos(angle) * kr - dot,
      ky + Math.sin(angle) * kr - dot,
      2 * dot,
      2 * dot,
      ring,
    );
  }
  const red = rgb(0xe34d52);
  paint.rect(kx - 5 * ts, ky - ts, 10 * ts, 2 * ts, red);
  paint.rect(kx - ts, ky - 5 * ts, 2 * ts, 10 * ts, red);
}

/** @param {Painter} paint @param {UiElement} element @param {number} ts */
function drawIdleControl(paint, element, ts) {
  disc(
    paint,
    element.cx ?? 0,
    element.cy ?? 0,
    (element.r ?? 0) * 0.8,
    rgb(0xffffff, 0.12),
    Math.max(1, 2 * ts),
  );
}
