// @ts-check
import { scrollPickup } from "./panels.js";
import { pickupGridStacks, pickupSources } from "./pickup-grid-view.js";

/**
 * The bridge from the game to the canvas UI: the `UiView` that `ui.js` lays out,
 * the current layout, list scrolling, the safe-area insets, and fullscreen.
 * `ui.js` owns the layout and `render.js` draws it; this file only describes
 * the game to them.
 */

import { ENCOUNTER_HEALTH } from "../shared/melee.js";
import { TEXT_SIZES } from "../shared/chat.js";
import { VOICES_LEVELS } from "./chatter.js";
import { MUSIC_LEVELS } from "./music.js";
import { EFFECTS_LEVELS } from "./sfx.js";
import { clamp } from "./ui-kit.js";
import {
  displayedSwitch,
  heldDisplay,
  hotbarDisplay,
  inventoryDisplay,
} from "./display.js";
import { build } from "./build.js";
import { layoutUi } from "./ui-layout.js";
import { openLevel } from "./input-values.js";
import { selectedMenuRow } from "./menu-nav.js";

/** @typedef {import('./client-context.js').Context} Context */

function isStandalone(/** @type {Context} */ ctx) {
  return Boolean(/** @type {{standalone?:boolean}} */ (navigator).standalone) ||
    Boolean(ctx.standaloneQuery?.matches);
}

/** @param {Context} ctx */
function menuView(ctx) {
  const { scene, ui } = ctx;
  return scene.menu
    ? {
      open: true,
      page: scene.menuPage,
      row: selectedMenuRow(scene.menuPage, ctx.nav.rows),
      scale: scene.uiScale,
      textSize: scene.textSize,
      sizes: TEXT_SIZES,
      voices: ctx.chatter.level,
      voiceLevels: VOICES_LEVELS,
      music: ctx.music.level,
      musicLevels: MUSIC_LEVELS,
      effects: ctx.sfx.level,
      effectsLevels: EFFECTS_LEVELS,
      mode: scene.inputMode,
      build: ui.offline ? `${build.line}  OFFLINE` : build.line,
      audio: audioLine(ctx),
    }
    : undefined;
}

/** @param {Context} ctx */
function hotbarUi(ctx) {
  const bar = hotbarDisplay(ctx);
  if (!bar) return;
  const pending = displayedSwitch(ctx, bar);
  const stacks = inventoryDisplay(ctx);
  return {
    slots: bar.slots.map((item) => ({
      item,
      available: stacks.some((stack) => stack.kind === item && stack.count > 0),
    })),
    selected: pending ? pending.slot : bar.active,
    progress: pending
      ? clamp(
        (ctx.scene.world.tick - pending.startTick) /
          (pending.readyTick - pending.startTick),
        0,
        1,
      )
      : null,
  };
}

/** What the layout needs to know about the game right now. @param {Context} ctx @returns {import('./ui-types.js').UiView} */
function uiView(ctx) {
  const { scene, ui, bag, shop, stamina } = ctx;
  const now = performance.now();
  const notice = scene.notice && now < scene.notice.until
    ? scene.notice.text
    : scene.status;
  const health = scene.world.players[scene.localId]?.health;
  const players =
    Object.values(scene.world.players).filter((player) =>
      !player.npc && player.id !== "npc-corner"
    ).length;
  const touch = Boolean(ctx.touchQuery?.matches);
  const grid = ctx.pickupGrid;
  const sources = grid.tile ? pickupSources(ctx) : [];
  return {
    width: ctx.canvas.clientWidth,
    height: ctx.canvas.clientHeight,
    safe: scene.safe,
    scale: scene.uiScale,
    dpr: globalThis.devicePixelRatio || 1,
    touch,
    loading: scene.loading,
    status: health === undefined
      ? notice.slice(0, 75)
      : `HP ${health}/${ENCOUNTER_HEALTH}  ${notice.slice(0, 75)}`,
    displayStatus: scene.displayStatus,
    update: ui.updateAvailable
      ? "A newer version is available. Reload to update; guests will rejoin."
      : undefined,
    diagnostics: ui.diagnosticsOpen && !ctx.isAdmin
      ? `${ui.diagnostics}\n${ctx.music.line()}\n${ctx.sfx.line()}`
      : null,
    zoom: scene.touchGesture || now < scene.hudUntil
      ? `Z ${scene.viewZ}  ZOOM ${(scene.zoom / scene.baseZoom).toFixed(2)}`
      : null,
    // Only a browser tab offers fullscreen; a Home Screen app already fills the screen.
    fullscreen: !isStandalone(ctx),
    fullscreenOn: document.fullscreenElement === ctx.gameRoot,
    host: ctx.isAdmin ? undefined : {
      tools: ui.hostTools,
      players,
      joinOpen: ui.joinOpen && !ui.offline,
      qr: ui.qrReady && Boolean(ctx.host?.registered),
      offline: ui.offline,
    },
    held: heldDisplay(ctx),
    hotbar: hotbarUi(ctx),
    actionGesture:
      (/** @type {import("./scene-types.js").Scene} */ (scene)).actionGesture,
    stamina: {
      on: stamina.sprint,
      locked: ctx.sprintInput.latched,
      recovering: stamina.locked,
    },
    logButton: { open: ui.logOpen },
    bagOpenButton: bag.isOpen,
    pickupOpen: Boolean(grid.tile),
    pickup: grid.tile
      ? {
        title: grid.source === null
          ? "Sources"
          : sources.find(({ id }) => id === grid.source && id)?.title ??
            "Pickup",
        stacks: pickupGridStacks(ctx),
        selected: grid.selected,
        top: grid.top,
        columns: grid.columns,
        sources: grid.source === null ? sources : undefined,
      }
      : undefined,
    chat: scene.chatOpen
      ? {
        open: true,
        draft: scene.chatDraft,
        page: ui.chatPage,
        shift: ui.chatShift,
      }
      : undefined,
    menu: menuView(ctx),
    backButton: openLevel(ctx) !== null,
    log: {
      open: ui.logOpen,
      lines: scene.hearingLog.lines,
      scroll: ui.logScroll,
    },
    bag: {
      open: bag.isOpen,
      stacks: bag.stacks,
      selected: bag.selected,
      held: bag.held,
    },
    shop: {
      open: shop.isOpen(),
      level: shop.level,
      title: shop.npc?.name ?? "Shopkeeper",
      choices: shop.choices,
      trade: shop.trade,
      selected: shop.selected,
      scroll: shop.scroll,
    },
    sessions: ui.sessions,
  };
}

/** Lay the UI out for this moment. Every frame and every pointer event asks. @param {Context} ctx */
export function currentLayout(ctx) {
  return layoutUi(uiView(ctx));
}

/**
 * A list moved by a drag or the wheel. A positive distance shows later rows.
 * @param {Context} ctx @param {string} list @param {number} pixels
 */
export function scrollList(ctx, list, pixels) {
  const { scene, ui } = ctx;
  const layout = scene.ui?.layout ?? currentLayout(ctx);
  const trade = list === "trade:0" || list === "trade:1";
  const unit = list === "log"
    ? 20 * layout.ts
    : list === "pickup"
    ? (layout.elements.find((el) => el.id.startsWith("take:"))?.rect.h ?? 40) +
      4
    : trade
    ? (layout.elements.find((el) =>
      el.scroll === list && el.kind === "trade-row"
    )?.rect.h ?? 42) + 2
    : Math.max(40 * scene.uiScale, 16 * layout.ts + 12 * scene.uiScale) +
      4 * scene.uiScale;
  const key = list === "log"
    ? "log"
    : list === "pickup"
    ? "pickup"
    : list === "trade:0"
    ? "tradeLeft"
    : list === "trade:1"
    ? "tradeRight"
    : "shop";
  ui.scrollRemainder[key] += pixels;
  const rows = Math.trunc(ui.scrollRemainder[key] / unit);
  if (!rows) return;
  ui.scrollRemainder[key] -= rows * unit;
  if (list === "log") ui.logScroll = Math.max(0, ui.logScroll - rows);
  else if (list === "pickup") scrollPickup(ctx, rows);
  else ctx.shop.scrollBy(rows, trade ? Number(list.slice(-1)) : undefined);
}

/** @param {Context} ctx */
export async function toggleFullscreen(ctx) {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await ctx.gameRoot.requestFullscreen();
    ctx.scene.displayStatus = "";
  } catch {
    ctx.scene.displayStatus =
      "Fullscreen unavailable. Add this page to your Home Screen.";
  }
}

/**
 * Measure the safe-area insets: the canvas draws its own text, so it needs them as numbers.
 * CSS cannot hand `env()` to script, so a hidden element padded by it is read instead.
 * @param {Context} ctx
 */
export function bindSafeArea(ctx) {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;inset:0;visibility:hidden;pointer-events:none;" +
    "padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) " +
    "env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  document.body.append(probe);
  /** Specs and screenshots simulate a notch with `?harness&safe=top,right,bottom,left` (CSS pixels). */
  const override = (() => {
    const params = new URL(location.href).searchParams;
    if (!params.has("harness")) return null;
    const parts = (params.get("safe") ?? "").split(",").map(Number);
    return parts.length === 4 && parts.every((part) => part >= 0)
      ? { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] }
      : null;
  })();
  const measure = () => {
    if (override) {
      ctx.scene.safe = override;
      return;
    }
    const style = getComputedStyle(probe);
    ctx.scene.safe = {
      top: parseFloat(style.paddingTop) || 0,
      right: parseFloat(style.paddingRight) || 0,
      bottom: parseFloat(style.paddingBottom) || 0,
      left: parseFloat(style.paddingLeft) || 0,
    };
  };
  measure();
  globalThis.addEventListener("resize", measure);
  globalThis.addEventListener("orientationchange", measure);
}

/**
 * One short line on the menu's root page with the audio state, for a phone
 * that has no F3 panel: music status and role, effects samples loaded of the
 * total, each audio context's state, and the first error.
 * @param {Context} ctx
 */
function audioLine(ctx) {
  const music = ctx.music.state();
  const sfx = ctx.sfx.state();
  const parts = [
    `Music ${music.enabled === false ? "off" : music.status} ${
      music.role ?? ""
    } ${music.context}`,
    `Fx ${sfx.loaded}/${sfx.samples} ${sfx.context}`,
  ];
  if (sfx.decodeFailures || sfx.downloadFailures) {
    parts.push(`fail ${sfx.downloadFailures}dl ${sfx.decodeFailures}dec`);
  }
  const error = sfx.firstError || music.firstError;
  if (error) parts.push(error.slice(0, 40));
  return parts.join("  ");
}
