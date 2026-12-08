// @ts-check
import { PICKAXE } from "../shared/items.js";

/** @typedef {import('./ui-layout-context.js').LayoutContext} LayoutContext */
/** @typedef {import('./ui-types.js').UiElement} UiElement */

/** @param {LayoutContext} ctx @param {number} x @param {number} y @param {number} size @param {boolean} touch */
export function layoutSprint(ctx, x, y, size, touch) {
  const rect = ctx.box(x, y, size, size);
  const stamina = ctx.view.stamina;
  ctx.add({
    id: "btn:sprint",
    kind: "button",
    rect,
    hit: touch,
    act: touch ? "down" : undefined,
    glyph: "sprint",
    on: stamina?.on,
    locked: stamina?.locked,
    recovering: stamina?.recovering,
    fill: stamina?.value ?? 1,
  });
  return rect;
}

/** @param {LayoutContext} ctx @param {import('./ui-types.js').Rect} bag @param {number} limit */
export function layoutHotbar(ctx, bag, limit) {
  const bar = ctx.view.hotbar;
  if (!bar?.slots.length) return [];
  const { s, touch, add, box } = ctx;
  const gap = 4 * s;
  const edge = bag.x - 12 * s;
  const size = Math.min(
    44 * s,
    bag.h,
    (edge - limit - gap * (bar.slots.length - 1)) / bar.slots.length,
  );
  if (size <= 0) return [];
  const x = edge - bar.slots.length * size - (bar.slots.length - 1) * gap;
  return bar.slots.map((slot, index) => {
    const rect = box(
      x + index * (size + gap),
      bag.y + bag.h - size,
      size,
      size,
    );
    const on = index === bar.selected;
    add({
      id: `hotbar:${index}`,
      kind: "hotbar",
      rect,
      hit: true,
      act: "down",
      item: slot.item ?? undefined,
      text: touch ? undefined : String(index + 1),
      dim: !slot.available,
      on,
      fill: on ? bar.progress ?? undefined : undefined,
    });
    return rect;
  });
}

/** One low movement stick and an independent equipped-item control. @param {LayoutContext} ctx */
export function layoutControls(ctx) {
  const {
    view,
    W,
    H,
    s,
    left,
    right,
    top,
    bottom,
    touch,
    keyboard,
    box,
    add,
  } = ctx;
  /** @type {import('./ui-types.js').Rect[]} */
  const controlRects = [];
  let controlsTop = bottom - ctx.edge;
  if (!touch || keyboard) return { controlsTop, controlRects };
  const width = right - left;
  const gap = 8;
  const gutter = 12;
  const small = Math.min(56, 44 * s, width * 0.15);
  const itemSize = small + 8;
  const rowY = bottom - gutter - small;
  // The world pickup grid reaches below the entity. Keep its cells above a
  // compact action footer instead of covering them with the broad action zone.
  const regionHeight = view.pickupOpen
    ? Math.max(small, Math.min(72, H * 0.12))
    : Math.min(240 * s, H * (view.bag?.open || view.shop?.open ? 0.28 : 0.44));
  const regionY = Math.max(
    top + small + 2 * gutter,
    bottom - gutter - regionHeight,
  );
  const regionH = bottom - gutter - regionY;
  const usable = width - 2 * gutter - Math.min(56, width * 0.15) - gap;
  const moveW = (usable - gap) * (W > H ? 0.46 : 0.40);
  const actionX = left + gutter + moveW + gap;
  const actionW = right - gutter - actionX;
  const radius = Math.min(64 * s, moveW * 0.48, H * 0.16);
  const moveRect = box(left + gutter, regionY, moveW, regionH);
  const actionRect = box(actionX, regionY, actionW, regionH);
  controlRects.push(moveRect, actionRect);
  add({
    id: "stick:move",
    kind: "stick",
    rect: moveRect,
    hit: true,
    round: false,
    floating: true,
    act: "stick",
    cx: moveRect.x + moveW / 2,
    cy: regionY + regionH / 2,
    r: radius,
  });
  add({
    id: "btn:interact",
    kind: "action",
    rect: actionRect,
    hit: true,
    round: false,
    act: "down",
    cx: actionX + actionW / 2,
    cy: regionY + regionH / 2,
    r: Math.min(actionW, regionH) / 2,
  });
  /** @param {string} id @param {number} x @param {number} y @param {number} size @param {Partial<UiElement>} extra */
  function button(id, x, y, size, extra) {
    const rect = box(x, y, size, size);
    controlRects.push(rect);
    return add({
      id,
      kind: "round",
      rect,
      hit: true,
      round: false,
      act: "down",
      cx: x + size / 2,
      cy: y + size / 2,
      r: size / 2,
      ...extra,
    });
  }
  button("btn:chat", left + gutter, rowY, small, { glyph: "chat" });
  const itemRect = box(
    right - gutter - itemSize,
    bottom - gutter - itemSize,
    itemSize,
    itemSize,
  );
  controlRects.push(
    itemRect,
    ...layoutHotbar(ctx, itemRect, left + gutter + small + gap),
  );
  add({
    id: "btn:bag",
    kind: "icon",
    rect: itemRect,
    hit: true,
    act: "down",
    item: view.held ?? PICKAXE,
    on: Boolean(view.bagOpenButton),
  });
  controlRects.push(layoutSprint(
    ctx,
    right - gutter - small,
    itemRect.y - gap - small,
    small,
    true,
  ));
  controlsTop = regionY;
  return { controlsTop, controlRects };
}
