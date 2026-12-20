// @ts-check
// The panels: log, host list, inventory and shop. Each function adds its elements to `ctx`.

import { ascii, clamp, TERMINAL_CAPTION_ROWS, wrapText } from "./ui-kit.js";
import { itemInfo } from "../shared/items.js";
import { TRADER_DESCRIPTION } from "../shared/npc-conversation.js";

/** @typedef {import('./ui-types.js').Rect} Rect */
/** @typedef {import('./ui-types.js').UiLayout} UiLayout */
/** @typedef {import('./ui-layout-context.js').LayoutContext} LayoutContext */

/** @param {NonNullable<LayoutContext['view']['log']>['lines']} feed @param {number} columns */
function logRows(feed, columns) {
  /** @type {{text:string,kind:string,speaker:number}[]} */
  const wrapped = [];
  for (const line of feed) {
    const prefix = line.kind === "chat" ? `${ascii(line.speaker ?? "")}: ` : "";
    const lines = wrapText(`${prefix}${ascii(line.text ?? "")}`, columns);
    for (const [index, text] of lines.entries()) {
      wrapped.push({
        text,
        kind: line.kind,
        speaker: index === 0 ? prefix.length : 0,
      });
    }
  }
  return wrapped;
}

/**
 * The area panels may use: the middle of the screen, above the controls.
 * @param {LayoutContext} ctx
 * @param {Pick<ReturnType<typeof import('./ui-layout-controls.js').layoutControls>, "controlRects"> & Pick<ReturnType<typeof import('./ui-layout-hud.js').layoutStatus>, "leftY">} input
 */
export function layoutArea(ctx, input) {
  const {
    view,
    H,
    s,
    ts,
    cw,
    lh,
    pitch,
    edge,
    touch,
    safeRect,
    right,
    top,
    bottom,
    elements,
    add,
    box,
    left,
  } = ctx;
  const { controlRects, leftY } = input;
  const panelTop = touch ? top + 64 * s : top + edge;
  /**
   * The lowest edge a panel centered at `x` with width `w` may reach.
   * @param {number} x @param {number} w
   */
  const panelLimit = (x, w) => {
    let limit = bottom - edge;
    for (const rect of controlRects) {
      if (rect.x < x + w / 2 && rect.x + rect.w > x - w / 2) {
        limit = Math.min(limit, rect.y - 8 * s);
      }
    }
    for (const element of elements) {
      if (element.kind !== "stick") continue;
      if (
        element.rect.x < x + w / 2 &&
        element.rect.x + element.rect.w > x - w / 2
      ) {
        limit = Math.min(limit, element.rect.y - 8 * s);
      }
    }
    return limit;
  };
  const middle = (left + right) / 2;
  const headerH = 32 * s;
  /**
   * A panel frame with a title bar and a close button.
   * @param {string} id @param {Rect} rect @param {string} title @param {string} color
   */
  const frame = (id, rect, title, color) => {
    add({ id: `panel:${id}`, kind: "panel", rect, blocks: true });
    add({
      id: `text:${id}-title`,
      kind: "text",
      rect: box(
        rect.x + 10 * s,
        rect.y + (headerH - lh) / 2,
        title.length * cw,
        lh,
      ),
      text: title,
      color,
      scale: ts,
      align: "left",
    });
    const closeSize = headerH - 4 * s;
    add({
      id: `btn:${id}-close`,
      kind: "button",
      rect: box(
        rect.x + rect.w - closeSize - 4 * s,
        rect.y + 2 * s,
        closeSize,
        closeSize,
      ),
      hit: true,
      act: "down",
      glyph: "x",
    });
  };

  /** @type {UiLayout["logList"]} */
  let logList = null;
  const log = view.log;
  if (log?.open) {
    const w = Math.min(420 * s, safeRect.w - 2 * edge);
    const maxH = Math.min(0.38 * H, 300 * s);
    const y = Math.max(top + 62 * s, leftY);
    const columns = Math.max(4, Math.floor((w - 20 * s) / cw));
    /** @type {{text:string,kind:string,speaker:number}[]} */
    const wrapped = logRows(log.lines, columns);
    const capacity = Math.max(1, Math.floor((maxH - headerH - 8 * s) / pitch));
    if (!wrapped.length) {
      wrapped.push({ text: "Nothing heard yet.", kind: "empty", speaker: 0 });
    }
    const shown = Math.min(capacity, wrapped.length);
    const h = headerH + 8 * s + Math.max(1, shown) * pitch;
    const maxScroll = Math.max(0, wrapped.length - capacity);
    const scroll = clamp(Math.round(log.scroll), 0, maxScroll);
    frame("log", box(left + edge, y, w, h), "HEARING LOG", "cream");
    const listRect = box(left + edge, y + headerH, w, h - headerH);
    add({
      id: "list:log",
      kind: "zone",
      rect: listRect,
      blocks: true,
      hit: true,
      act: "tap",
      scroll: "log",
    });
    const end = wrapped.length - scroll;
    const start = Math.max(0, end - capacity);
    for (let index = start; index < end; index++) {
      const line = wrapped[index];
      add({
        id: `line:log:${index}`,
        kind: "line",
        rect: box(
          listRect.x + 10 * s,
          listRect.y + 4 * s + (index - start) * pitch,
          line.text.length * cw,
          lh,
        ),
        text: line.text,
        color: line.kind === "system"
          ? "amber"
          : line.kind === "empty"
          ? "dim"
          : "cream",
        speaker: line.speaker,
      });
    }
    logList = { capacity, total: wrapped.length, scroll };
  }
  return { panelTop, panelLimit, middle, headerH, frame, logList };
}

/**
 * The /host world list.
 * @param {LayoutContext} ctx
 */
export function layoutHostList(ctx) {
  const {
    view,
    H,
    s,
    ts,
    cw,
    lh,
    pitch,
    edge,
    safeRect,
    right,
    top,
    add,
    box,
  } = ctx;
  const sessions = view.sessions;
  if (sessions?.open) {
    const w = Math.min(300 * s, 0.75 * safeRect.w);
    const columns = Math.floor((w - 20 * s) / cw);
    const stats = sessions.stats
      ? wrapText(ascii(sessions.stats), columns)
      : [];
    const rowH = 36 * s;
    const maxRows = Math.max(
      1,
      Math.floor((0.5 * H - 3 * pitch - stats.length * pitch) / (rowH + 6 * s)),
    );
    const items = sessions.items.slice(0, maxRows);
    const h = 12 * s + pitch * 1.5 + stats.length * pitch + 8 * s +
      items.length * (rowH + 6 * s) + 8 * s;
    const x = right - edge - w;
    const y = top + 72 * s;
    add({
      id: "panel:sessions",
      kind: "panel",
      rect: box(x, y, w, h),
      blocks: true,
    });
    let cursor = y + 10 * s;
    add({
      id: "text:sessions-title",
      kind: "text",
      rect: box(x + 10 * s, cursor, 14 * cw, lh),
      text: "ACTIVE WORLDS",
      color: "amber",
      scale: ts,
      align: "left",
    });
    cursor += pitch * 1.5;
    add({
      id: "text:sessions-status",
      kind: "text",
      rect: box(x + 10 * s, cursor - 4 * s, w - 20 * s, pitch),
      text: ascii(sessions.status).slice(0, columns),
      color: "cream",
      scale: ts,
      align: "left",
    });
    cursor += pitch;
    if (stats.length) {
      add({
        id: "text:sessions-stats",
        kind: "text",
        rect: box(x + 10 * s, cursor, w - 20 * s, stats.length * pitch),
        text: stats.join("\n"),
        color: "dim",
        scale: ts,
        align: "left",
      });
      cursor += stats.length * pitch;
    }
    cursor += 8 * s;
    for (const item of items) {
      add({
        id: `btn:session:${item.id}`,
        kind: "button",
        rect: box(x + 10 * s, cursor, w - 20 * s, rowH),
        hit: true,
        act: "down",
        text: `Join ${item.id.slice(0, 8)} - WebRTC`.slice(0, columns),
        align: "left",
      });
      cursor += rowH + 6 * s;
    }
  }
}

/** @typedef {ReturnType<typeof layoutArea>} PanelArea */

/** @param {number} width */
export function bagColumns(width) {
  return width < 600 ? 4 : 6;
}

/** @param {LayoutContext} ctx @param {Rect} rect @param {string} id @param {string} title @param {number} scale */
function terminal(ctx, rect, id, title, scale) {
  const { add, box, touch } = ctx;
  const { x, y, w, h } = rect;
  const char = 8 * scale;
  const captionH = TERMINAL_CAPTION_ROWS * scale;
  add({ id: `panel:${id}`, kind: "terminal", rect, scale, blocks: true });
  /**
   * @param {string} key @param {string} text @param {boolean} lower
   * @param {boolean} right @param {boolean} hit @param {string} [color]
   */
  function caption(key, text, lower, right, hit, color = "cream") {
    const width = (text.length + 2) * char;
    add({
      id: key,
      kind: "caption",
      text,
      color,
      scale,
      align: "center",
      hit,
      act: "down",
      rect: box(
        right ? x + w - width - 2 * char : x + 2 * char,
        lower ? y + h - captionH : y,
        width,
        captionH,
      ),
    });
  }
  const quit = touch ? "Quit" : "Q-Quit";
  caption(
    `text:${id}-title`,
    ascii(title).slice(0, Math.max(1, Math.floor(w / char) - quit.length - 9)),
    false,
    false,
    false,
    "lavender",
  );
  caption(`btn:${id}-close`, quit, false, true, true);
  return caption;
}

/** @param {LayoutContext} ctx @param {PanelArea} input */
export function layoutInventory(ctx, input) {
  const { view, touch, safeRect, add, box } = ctx;
  const { panelTop, panelLimit, middle } = input;
  const bag = view.bag?.open ? view.bag : undefined;
  const pickup = view.pickup;
  if (!bag && !pickup) return;
  const id = bag ? "bag" : "pickup";
  const stacks = bag?.stacks ?? pickup?.stacks ?? [];
  const columns = bag ? bagColumns(safeRect.w) : pickup?.columns ?? 3;
  const rows = pickup?.sources
    ? Math.min(3, pickup.sources.length)
    : pickup
    ? 3
    : Math.max(1, Math.ceil(stacks.length / columns));
  const w = Math.min(columns === 1 ? 416 : columns * 80 + 96, safeRect.w - 20);
  const available = Math.max(100, panelLimit(middle, w) - panelTop);
  const scale = w < 410 || available < 260 ? 1 : 2;
  const pad = 16 * scale;
  const glyph = 16 * scale;
  const gap = 4;
  const slot = Math.max(
    16,
    Math.min(
      76,
      Math.floor((w - 2 * pad - (columns - 1) * gap) / columns),
      Math.floor(
        (available - 4 * glyph - (rows - 1) * gap) / Math.max(1, rows),
      ),
    ),
  );
  const gridW = columns === 1 ? w - 2 * pad : columns * (slot + gap) - gap;
  const gridH = rows * (slot + gap) - gap;
  const h = gridH + 4 * glyph;
  const x = middle - w / 2;
  const y = panelTop + Math.max(0, (available - h) / 2);
  const title = bag ? "Inventory" : pickup?.title ?? "Pickup";
  const caption = terminal(ctx, box(x, y, w, h), id, title, scale);
  const selected = bag?.selected ?? pickup?.selected ?? 0;
  const first = pickup ? pickup.top * columns : 0;
  const current = stacks[selected];
  const name = pickup?.sources
    ? "Choose a source"
    : current
    ? `${itemInfo(current.kind)?.name ?? current.kind} x${current.count}`
    : "Empty";
  const gx = middle - gridW / 2;
  const gy = y + 2 * glyph;
  add({
    id: `text:${id}-name`,
    kind: "text",
    text: name.slice(0, Math.floor(gridW / (8 * scale))),
    rect: box(gx, y + glyph, gridW, glyph),
    align: "left",
    scale,
  });
  if (pickup) {
    add({
      id: "list:pickup",
      kind: "zone",
      rect: box(gx, gy, gridW, gridH),
      blocks: true,
      hit: true,
      act: "tap",
      scroll: "pickup",
    });
  }
  for (let cell = 0; cell < columns * rows; cell++) {
    const index = first + cell;
    const stack = stacks[index];
    const rect = box(
      gx + cell % columns * (slot + gap),
      gy + Math.floor(cell / columns) * (slot + gap),
      columns === 1 ? gridW : slot,
      slot,
    );
    if (pickup?.sources) {
      const source = pickup.sources[index];
      if (!source) continue;
      add({
        id: `take:${source.id}`,
        kind: "row",
        rect,
        text: source.title,
        scale,
        hit: true,
        act: "tap",
        scroll: "pickup",
        on: selected === index,
      });
    } else {
      add({
        id: stack
          ? (bag ? `slot:${stack.kind}` : `take:${stack.kind}`)
          : `empty:${id}:${cell}`,
        kind: "slot",
        rect,
        hit: Boolean(stack),
        act: bag ? "down" : "tap",
        scroll: pickup ? "pickup" : undefined,
        item: stack?.kind,
        count: stack?.count,
        scale,
        text: pickup && cell === columns * rows - 1 &&
            first + cell + 1 < stacks.length
          ? "+"
          : undefined,
        on: Boolean(stack) && selected === index,
        held: Boolean(bag && stack && stack.kind === bag.held),
      });
    }
  }
  if (bag) {
    caption("btn:bag-hold", touch ? "Hold" : "Space-Hold", true, false, true);
    caption("btn:bag-drop", touch ? "Drop" : "X-Drop", true, true, true);
  } else {
    if (!touch) {
      caption(
        "text:pickup-nav",
        pickup?.sources ? "I/K" : "IJKL",
        true,
        false,
        false,
      );
    }
    caption(
      "btn:pickup-take",
      pickup?.sources
        ? (touch ? "Open" : "Space-Open")
        : (touch ? "Take" : "Space-Take"),
      true,
      true,
      true,
    );
  }
}

/**
 * The trader panel: the conversation (the NPC's description as silent context
 * above the lines the player can say), or the item list inside it.
 * @param {LayoutContext} ctx
 * @param {Pick<ReturnType<typeof import('./ui-layout-panels.js').layoutArea>, "panelTop" | "panelLimit" | "middle" | "headerH" | "frame">} input
 */
export function layoutShop(ctx, input) {
  const { view, s, ts, lh, pitch, cw, edge, touch, safeRect, add, box } = ctx;
  const { panelTop, panelLimit, middle, headerH, frame } = input;
  /** @type {UiLayout["shopList"]} */
  let shopList = null;
  const shop = view.shop;
  if (shop?.open && shop.level === "items") {
    return layoutTrade(ctx, input, shop);
  }
  if (shop?.open) {
    const w = Math.min(380 * s, safeRect.w - 2 * edge);
    const limit = panelLimit(middle, w);
    const rowH = Math.max(40 * s, lh + 12 * s);
    const footH = pitch + 10 * s;
    const description = wrapText(
      TRADER_DESCRIPTION,
      Math.floor((w - 20 * s) / cw),
    );
    const contextH = description.length
      ? description.length * pitch + 8 * s
      : 0;
    const top = headerH + contextH;
    const maxH = Math.max(top + footH + rowH + 16 * s, limit - panelTop);
    const capacity = Math.max(
      1,
      Math.floor((maxH - top - footH - 12 * s) / (rowH + 4 * s)),
    );
    const entries = shop.choices.map((choice) => ({
      name: choice.name,
      text: ascii(choice.text),
      on: choice.on,
    }));
    const shown = Math.min(capacity, entries.length);
    const listH = shown * (rowH + 4 * s) + 12 * s;
    const h = top + listH + footH;
    const x = middle - w / 2;
    frame(
      "shop",
      box(x, panelTop, w, h),
      ascii(shop.title).toUpperCase(),
      "amber",
    );
    description.forEach((line, n) =>
      add({
        id: `text:shop-context-${n}`,
        kind: "text",
        rect: box(
          x + 10 * s,
          panelTop + headerH + 4 * s + n * pitch,
          w - 20 * s,
          pitch,
        ),
        text: line,
        color: "dim",
        scale: ts,
        align: "left",
      })
    );
    const maxScroll = Math.max(0, entries.length - capacity);
    const scroll = clamp(Math.round(shop.scroll), 0, maxScroll);
    const listTop = panelTop + top;
    add({
      id: "list:shop",
      kind: "zone",
      rect: box(x, listTop, w, listH),
      blocks: true,
      hit: true,
      act: "tap",
      scroll: "shop",
    });
    for (let n = 0; n < shown; n++) {
      const entry = entries[scroll + n];
      if (!entry) break;
      add({
        id: `row:${entry.name}`,
        kind: "row",
        rect: box(
          x + 6 * s,
          listTop + 6 * s + n * (rowH + 4 * s),
          w - 12 * s,
          rowH,
        ),
        hit: true,
        act: "tap",
        scroll: "shop",
        ...entry,
      });
    }
    add({
      id: "text:shop-hint",
      kind: "text",
      rect: box(x + 10 * s, panelTop + h - footH + 6 * s, w - 20 * s, pitch),
      text: touch
        ? "Tap a line to say it"
        : "IJKL: choose  Space: say  Q: back",
      color: "dim",
      scale: ts,
      align: "left",
    });
    shopList = {
      x,
      y: listTop,
      w,
      h: listH,
      capacity,
    };
  }
  return { shopList };
}

/** @param {LayoutContext} ctx @param {Pick<PanelArea,"panelTop"|"panelLimit"|"middle">} area @param {NonNullable<LayoutContext["view"]["shop"]>} shop */
function layoutTrade(ctx, area, shop) {
  const { add, box, safeRect, touch } = ctx;
  const { middle, panelTop, panelLimit } = area;
  const trade = shop.trade;
  if (!trade) return { shopList: null };
  const w = Math.min(900, safeRect.w - 20);
  const rawHeight = panelLimit(middle, w) - panelTop;
  const scale = w < 640 || rawHeight < 340 ? 1 : 2;
  const char = 8 * scale;
  const glyph = 16 * scale;
  const pad = 14;
  const controlH = touch ? 36 : 2 * glyph;
  const overhead = 6 * glyph + controlH + 12 + 3 * scale;
  const available = Math.max(0, rawHeight);
  const rowH = Math.max(
    30,
    Math.min(scale === 1 ? 44 : 68, Math.floor((available - overhead) / 2)),
  );
  const capacity = Math.max(
    1,
    Math.min(5, Math.floor((available - overhead) / rowH)),
  );
  const shown = Math.min(
    capacity,
    Math.max(1, ...trade.columns.map(({ rows }) => rows.length)),
  );
  const h = overhead + shown * rowH;
  const x = middle - w / 2;
  const y = panelTop + Math.max(0, (available - h) / 2);
  const caption = terminal(ctx, box(x, y, w, h), "shop", "Trade", scale);
  const columnW = Math.floor((w - 2 * pad - 10) / 2);
  const listY = y + 4 * glyph;
  const controlsY = listY + shown * rowH + glyph + 4;
  const action = trade.pending ? "Offering..." : "Offer Trade";
  const actionW = (action.length + 2) * char;
  add({
    id: "btn:trade-offer",
    kind: "button",
    rect: box(
      x + w - pad - actionW,
      y + glyph * 1.35,
      actionW,
      glyph * 1.4,
    ),
    text: action,
    scale,
    color: "mint",
    on: trade.offerFocused,
    sel: trade.offerFocused,
    act: "down",
    hit: !trade.pending,
  });
  for (const [side, column] of trade.columns.entries()) {
    const cx = x + pad + side * (columnW + 10);
    const name = side ? shop.title : "You";
    add({
      id: `text:trade-name:${side}`,
      kind: "text",
      rect: box(cx, listY - glyph, columnW, glyph),
      text: ascii(name).slice(0, Math.floor(columnW / char)),
      scale,
      align: "left",
      color: side ? "lavender" : "mint",
    });
    const scroll = Math.max(
      0,
      Math.min(column.scroll, column.rows.length - capacity),
    );
    const scrollId = `trade:${side}`;
    add({
      id: `list:${scrollId}`,
      kind: "zone",
      rect: box(cx, listY, columnW, shown * rowH),
      blocks: true,
      hit: true,
      act: "tap",
      scroll: scrollId,
    });
    const visibleRows = capacity === 1 || !column.rows.length
      ? column.rows.slice(scroll, scroll + capacity)
      : [column.rows[0], ...column.rows.slice(scroll + 1, scroll + capacity)];
    for (const [offset, row] of visibleRows.entries()) {
      add({
        id: `row:${side}:${row.kind}`,
        kind: "trade-row",
        rect: box(cx, listY + offset * rowH, columnW, rowH - 2),
        text: itemInfo(row.kind)?.name ?? row.kind,
        item: row.kind,
        sub: `${row.price}c`,
        sub2: `${row.offered}/${row.count}`,
        scale,
        on: !trade.offerFocused && trade.side === side &&
          trade.selected === (capacity === 1 || offset ? scroll + offset : 0),
        held: row.offered > 0,
        hit: true,
        act: "tap",
        scroll: scrollId,
      });
    }
    add({
      id: `text:trade-total:${side}`,
      kind: "text",
      rect: box(cx, listY + shown * rowH, columnW, glyph),
      text: `Total ${column.total}c`,
      align: "left",
      scale,
      color: "gold",
    });
  }
  if (touch) {
    const width = Math.floor((w - pad * 2) / 5);
    for (
      const [index, [id, text]] of [
        ["less-percent", "-20%"],
        ["less", "-1"],
        ["all", "All/None"],
        ["more", "+1"],
        ["more-percent", "+20%"],
      ].entries()
    ) {
      add({
        id: `btn:trade-${id}`,
        kind: "button",
        rect: box(
          x + pad + index * width,
          controlsY,
          width - 2,
          36,
        ),
        text,
        scale: 1,
        hit: true,
        act: "down",
      });
    }
  } else {
    const hints = trade.editing
      ? [
        "I/K Rows   J/L Quantity",
        "Shift 5   Ctrl/Alt 20%   Shift+Space All/None",
      ]
      : ["I/K Rows   J/L Side", "Shift+Space All/None"];
    for (const [index, text] of hints.entries()) {
      add({
        id: `text:trade-hint:${index}`,
        kind: "text",
        rect: box(x + pad, controlsY + index * glyph, w - 2 * pad, glyph),
        text,
        align: "left",
        color: "dim",
        scale: text.length * char > w - 2 * pad ? 1 : scale,
      });
    }
    caption(
      "btn:trade-edit",
      trade.editing ? "Space-Done" : "Space-Edit",
      true,
      true,
      true,
    );
  }
  caption("btn:trade-clear", "Clear", true, false, true);
  return { shopList: { x, y: listY, w, h: shown * rowH, capacity } };
}
