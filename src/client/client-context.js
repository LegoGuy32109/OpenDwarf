// @ts-check
// Client state construction. Startup owns the DOM and supplies this state to features.

import { cancelPendingAction } from "./action-cancellation.js";
import { createActionGesture } from "../shared/single-plane.js";
import { createSprintInput } from "./sprint-input.js";
import { createWorld } from "../shared/world.js";
import { createVisibility } from "../shared/visibility.js";
import { layoutFromParams } from "../shared/spawn-room.js";
import { createPresentation } from "./presentation.js";
import { parseTextSize, TEXT_SIZE_KEY } from "../shared/chat.js";
import { createChatter, parseVoicesLevel, VOICES_KEY } from "./chatter.js";
import { createMusic, MUSIC_KEY, parseMusicLevel } from "./music.js";
import { createSoundEvents } from "./sound-events.js";
import { createSfx, EFFECTS_KEY, parseEffectsLevel } from "./sfx.js";
import { addSystemLine, createHearingLog } from "../shared/hearing-log.js";
import { createStamina } from "../shared/stamina.js";
import {
  dropBagItem,
  flash,
  holdItem,
  submitTrade,
  talkRequest,
  typing,
} from "./client-actions.js";
import { build } from "./build.js";
import { createInventoryPanel } from "./inventory-panel.js";
import { createShopPanel } from "./shop-panel.js";
import { createPickupGrid } from "./pickup-grid.js";
import { createMenuNav } from "./menu-nav.js";
import { createFrameStats } from "./frame-stats.js";

/** @typedef {ReturnType<typeof import('./network-host.js').startHost>} Host */
/** @typedef {ReturnType<typeof import('./network-guest.js').joinWorld>} Guest */
/** @typedef {ReturnType<typeof createContext>} Context */

/** @param {string} selector */
const $ = (
  selector,
) => /** @type {HTMLElement} */ (document.querySelector(selector));

/** Private browsing can block storage; the default size then applies. */
function storedTextSize() {
  try {
    return localStorage.getItem(TEXT_SIZE_KEY);
  } catch {
    return null;
  }
}

/** Private browsing can block storage; Medium then applies. */
function storedVoices() {
  try {
    return localStorage.getItem(VOICES_KEY);
  } catch {
    return null;
  }
}

/** Private browsing can block storage; 50% then applies. */
function storedMusic() {
  try {
    return localStorage.getItem(MUSIC_KEY);
  } catch {
    return null;
  }
}

/** Private browsing can block storage; 75% then applies. */
function storedEffects() {
  try {
    return localStorage.getItem(EFFECTS_KEY);
  } catch {
    return null;
  }
}

export function createContext() {
  const params = new URL(location.href).searchParams;
  const gamepadDebug = params.has("gamepad-debug");
  const route = build.route(location.pathname);
  const touchQuery = globalThis.matchMedia?.("(pointer: coarse)");
  const baseZoom = touchQuery?.matches ? 0.8 : 1;

  const scene = {
    world: createWorld(),
    localId: "self",
    /** `room` is the spawn room; `test` is the old pillar and staircase for specs. */
    layout: /** @type {"room"|"test"} */ (layoutFromParams(params)),
    menu: false,
    menuPage: "root",
    uiScale: 1,
    textSize: parseTextSize(storedTextSize()),
    baseZoom,
    zoom: baseZoom,
    zoomTarget: baseZoom,
    viewZ: 0,
    viewMode: /** @type {"entity"|"master"} */ ("entity"),
    inputMode: "keyboard",
    hudUntil: 0,
    touchGesture: false,
    visibility: createVisibility(),
    camera: { x: 480, y: 480 },
    cameraControl: { free: false, x: 0, y: 0 },
    renderOffset: { x: 0, y: 0, z: 0 },
    presentation: createPresentation(),
    chatFeed: /** @type {import('../shared/chat.js').DisplayChatRecord[]} */ (
      []
    ),
    chatOpen: false,
    chatDraft: "",
    hearingLog: createHearingLog(),
    /** @param {string} text */
    systemLine: (text) => addSystemLine(scene.hearingLog, text),
    /** The screen's safe-area insets in CSS pixels (the notch, the home indicator). */
    safe: { top: 0, right: 0, bottom: 0, left: 0 },
    status: "Local world",
    /** Extra status lines at the top right, such as gamepad details. */
    displayStatus: "",
    /** The loading screen text, or null once the world can draw. */
    loading: /** @type {string|null} */ ("Connecting to world…"),
    /** What `ui.js` laid out this frame, for the renderer. */
    ui: /** @type {import('./scene-types.js').Scene["ui"]} */ (undefined),
    aim: { x: 0, y: 1 },
    movementInput: { x: 0, y: 0 },
    actionGesture: createActionGesture(),
    tileAim: /** @type {import('../shared/world.js').Tile|null} */ (null),
    tileAimMarker: false,
    swordAim:
      /** @type {import('./scene-types.js').Scene["swordAim"]} */ (null),
    staminaDisplay:
      /** @type {import('./scene-types.js').Scene["staminaDisplay"]} */ (
        undefined
      ),
    showHitboxes: false,
    /** Transport interruptions consume input without executing release. */
    cancelAction: () => cancelPendingAction(ctx),
    /** Mining actions to draw, with progress from 0 to 1. */
    mining:
      /** @type {NonNullable<import('./scene-types.js').Scene["mining"]>} */ ([]),
    /** Mining actions a guest was told about by the world host. */
    mineFeed:
      /** @type {import('./network-common.js').MineFeed|undefined} */ (undefined),
    terrainParticles: /** @type {boolean|undefined} */ (undefined),
    /** Dropped items to draw: the tiles the local player can see. */
    items: /** @type {import('../shared/items.js').DroppedEntry[]} */ ([]),
    /** The local player's inventory, for the panel and shop tickets. */
    inventory: /** @type {import('../shared/items.js').Stack[]} */ ([]),
    /** Dropped items and the inventory a guest was told about by the world host. */
    containers:
      /** @type {import('../shared/containers.js').Container[]} */ ([]),
    containerFeed:
      /** @type {import('../shared/containers.js').Container[]|undefined} */ (undefined),
    traderFeed:
      /** @type {import('../shared/shop.js').TraderStock[]|undefined} */ (undefined),
    pendingDrops: /** @type {Map<number,string>} */ (new Map()),
    itemActionReply:
      /** @type {((type:string,ok:boolean)=>void)|undefined} */ (undefined),
    itemFeed:
      /** @type {import('../shared/items.js').DroppedEntry[]|undefined} */ (undefined),
    inventoryFeed:
      /** @type {import('../shared/items.js').Stack[]|undefined} */ (undefined),
    /** The held item kind a guest was told about by the world host. */
    heldFeed: /** @type {string|undefined} */ (undefined),
    hotbarFeed:
      /** @type {import('../shared/hotbar.js').Hotbar|undefined} */ (undefined),
    swings:
      /** @type {import('../shared/melee.js').Swing[]|undefined} */ (undefined),
    pickupTarget: /** @type {import("../shared/items.js").Tile|null} */ (null),
    /** A short message that shows over the status line, such as a refused action. */
    notice: /** @type {{text:string,until:number}|undefined} */ (undefined),
    sessionId: "",
    /** Plays the sound events the world host sends this client. */
    hearSounds:
      /** @type {((list:import('../shared/sound.js').HeardSound[])=>void)|undefined} */ (undefined),
    /** Plays a local action after the world host accepts it. */
    ownAction:
      /** @type {((result:import('../shared/action-wire.js').ActionResult)=>void)|undefined} */ (undefined),
    /** Plays the track the world host cues (ADR 0009). */
    followMusic:
      /** @type {((cue:{key:string,hash:string},offsetSeconds:number)=>void)|undefined} */ (undefined),
    metrics:
      /** @type {{joinMs:number|null,rttMs:number[],route:string}|undefined} */ (undefined),
    telemetry:
      /** @type {((kind:"summary"|"connection"|"error"|"spike",fields?:Record<string,unknown>)=>void)|undefined} */ (undefined),
  };

  /** The sticks, the log, and the other UI state that no game module owns. */
  const ui = {
    sticks: {
      move: {
        active: false,
        x: 0,
        y: 0,
        dir: "center",
        originX: /** @type {number|undefined} */ (undefined),
        originY: /** @type {number|undefined} */ (undefined),
      },
      look: {
        active: false,
        x: 0,
        y: 0,
        dir: "center",
        originX: /** @type {number|undefined} */ (undefined),
        originY: /** @type {number|undefined} */ (undefined),
      },
    },
    /** A newer main exists than the build this host runs. */
    updateAvailable: false,
    chatPage: /** @type {"letters"|"symbols"} */ ("letters"),
    chatShift: false,
    logOpen: false,
    /** Lines the hearing log is scrolled up from its newest line. */
    logScroll: 0,
    joinOpen: false,
    qrReady: false,
    /** The page started with no network: a single-player world, with no join link. */
    offline: false,
    qrUrl: "",
    hostTools: false,
    diagnosticsOpen: false,
    diagnostics: "HOST  F3 close\nFPS …",
    /** Distance a drag or wheel has moved a list that is not yet a whole row. */
    scrollRemainder: {
      log: 0,
      pickup: 0,
      shop: 0,
      tradeLeft: 0,
      tradeRight: 0,
    },
    sessions: {
      open: false,
      status: "Looking for visitors…",
      stats: "",
      items: /** @type {{id:string}[]} */ ([]),
    },
  };

  /** Plays sound effects from tagged samples (ADR 0008). `?sfx=0` turns it off; test pages need `sfx=1`. */
  const sfx = createSfx({
    level: parseEffectsLevel(storedEffects()),
    enabled: params.get("sfx") !== "0" &&
      (!params.has("harness") || params.get("sfx") === "1"),
  });

  const ctx = {
    scene,
    ui,
    canvas: /** @type {HTMLCanvasElement} */ ($("#world")),
    /** Plays chatter for the bubbles in `scene.chatFeed` (ADR 0006). */
    chatter: createChatter({ level: parseVoicesLevel(storedVoices()) }),
    /** Plays background music from the device cache or the bucket (ADR 0007). `?music=0` turns it off; test pages need `music=1`. */
    music: createMusic({
      level: parseMusicLevel(storedMusic()),
      enabled: params.get("music") !== "0" &&
        (!params.has("harness") || params.get("music") === "1"),
    }),
    sfx,
    liveStatus: $("#live-status"),
    /** Plays the sound events this client hears and its own sounds (ADR 0008). */
    sounds: createSoundEvents({ scene, sfx }),
    gameRoot: $("#game"),
    touchQuery,
    standaloneQuery: globalThis.matchMedia?.("(display-mode: standalone)"),
    route,
    /** The session a join link names, or null. */
    joinRoute: route.kind === "join" ? route.session : null,
    /** Whether this tab is a guest (the admin and join pages), not the world host. */
    isAdmin: route.kind !== "play",
    isSynthetic: params.has("synthetic") && params.has("harness"),
    gamepadDebug,
    gamepadEnabled: !params.has("harness") || gamepadDebug,

    /** @type {Host|null} */
    host: null,
    /** @type {Guest|null} */
    guest: null,

    /** The inventory panel's selection and the held item. While it is open, interact and the look control drive it. */
    bag: createInventoryPanel({
      onDrop: (kind) => dropBagItem(ctx, kind),
      onHold: (kind) => {
        holdItem(ctx, kind);
      },
      onOpenChange: () => {
        typing(ctx);
      },
    }),
    /** The shop panel's selection. */
    shop: createShopPanel({
      offer: (offer) => submitTrade(ctx, offer),
      talk: (npc, choice) => {
        talkRequest(ctx, npc, choice);
      },
      flash: (text) => {
        flash(ctx, text);
      },
      onOpenChange: () => {
        typing(ctx);
      },
    }),
    pickupGrid: createPickupGrid(),
    /** Keys still held from the aim that opened the grid; their key repeat must not move the selector. */
    gridKeysAtOpen: /** @type {Set<string>} */ (new Set()),

    /** Keys held down, by `KeyboardEvent.code`. */
    held: /** @type {Set<string>} */ (new Set()),
    /** Movement keys pressed since the last tick, so a tap shorter than a tick counts. */
    pressed: /** @type {Set<string>} */ (new Set()),
    joystick: { x: 0, y: 0 },
    cameraStick: { x: 0, y: 0 },
    gamepadDirection: { x: 0, y: 0 },
    gamepadCamera: { x: 0, y: 0 },
    /** The D-pad direction. It moves the pickup grid's selector while the grid is open. */
    gamepadDpad: { x: 0, y: 0 },
    /** The right stick's direction, which steps the menus. The left stick keeps moving the player. */
    gamepadStick: { x: 0, y: 0 },
    /** The shared menu navigation state: the Escape menu's rows, the stick step, and the fresh-press gate. */
    nav: createMenuNav(),
    /** Whether Space is held, so a menu it opened is not confirmed by the same hold. */
    confirmKeyHeld: false,
    gamepadZoom: 0,
    gamepadIndex: -1,
    unsupportedGamepadId: "",
    gamepadId: "",
    gamepadActionBlocked: false,
    gamepadButtons: /** @type {Set<number>} */ (new Set()),
    /** Backspace on the keyboard repeats while the key is held. */
    backspaceTimer: /** @type {ReturnType<typeof setTimeout>|undefined} */ (
      undefined
    ),

    sequence: 0,
    /** Local stamina. A guest predicts with it; the world host decides for guests. */
    stamina: createStamina(),
    sprintInput: createSprintInput(),
    lastInputDirection: { x: 0, y: 0 },
    lastInputSent: -100,
    lastTyping: false,
    lastPlayerZ: 0,
    simulation:
      /** @type {ReturnType<typeof import("../shared/simulation.js").createSimulation>|null} */ (null),

    /** Fixed-step time not yet spent on world ticks, in milliseconds. */
    accumulator: 0,
    /** Frame times, phase timings and lag spikes, for F3 and telemetry. */
    frameStats: createFrameStats(),
    /** What the last frame drew, for the frame line and telemetry. */
    frameInfo: /** @type {import('./frame-stats.js').FrameInfo} */ ({
      viewMode: "entity",
      zoom: 1,
      chunks: 0,
    }),
    /** The local chat bands a host's own chat view remembers. */
    localChatBands:
      /** @type {Map<string,import('../shared/chat.js').ChatBand>} */ (
        new Map()
      ),
  };
  scene.hearSounds = (list) => ctx.sounds.hear(list);
  scene.ownAction = (result) => ctx.sounds.action(result);
  scene.followMusic = (cue, offset) => ctx.music.follow(cue, offset);
  scene.itemActionReply = (type, ok) => {
    if (type === "hold" && ok) ctx.bag.toggle(false);
    if (type === "trade") ctx.shop.settled(ok);
  };
  return ctx;
}
