// @ts-check

// The bag owns selection and sends hold and drop intents for the focused stack.

import { createStickStepper } from "./stick-step.js";

/** @typedef {import('../shared/items.js').Stack} Stack */

/** Slots per row. */
export const COLUMNS = 4;
/** Milliseconds between selection steps while a direction stays held. */
const REPEAT_MS = 180;

/**
 * Move a selection one step on the slot grid. Stepping off an edge stays put. A
 * diagonal that cannot go falls back to its horizontal, then vertical, part, so
 * a held aim key does not stop the other key.
 * @param {number} index @param {number} count @param {number} dx @param {number} dy
 * @returns {number}
 */
export function stepInventorySelection(
  index,
  count,
  dx,
  dy,
  columns = COLUMNS,
) {
  if (count <= 0) return 0;
  const column = index % columns + Math.sign(dx);
  const row = Math.floor(index / columns) + Math.sign(dy);
  const next = row * columns + column;
  if (column >= 0 && column < columns && row >= 0 && next < count) return next;
  if (dx && dy) {
    const sideways = stepInventorySelection(index, count, dx, 0, columns);
    return sideways !== index
      ? sideways
      : stepInventorySelection(index, count, 0, dy, columns);
  }
  return index;
}

/**
 * @param {object} options
 * @param {(kind:string)=>void} options.onHold called when the player chooses an item to hold
 * @param {(kind:string)=>void} [options.onDrop]
 * @param {()=>void} options.onOpenChange called after the panel opens or closes
 */
export function createInventoryPanel({ onHold, onDrop, onOpenChange }) {
  /** @type {Stack[]} */
  let stacks = [];
  let heldKind = "";
  let selected = 0;
  let selectedKind = "";
  let tapped = "";
  let columns = COLUMNS;
  let isOpen = false;
  /** The last direction the stick pointed, and when it last stepped. */
  let lastDirection = { x: 0, y: 0 };
  let lastStep = 0;
  const stick = createStickStepper();

  /** @param {boolean} [next] */
  function toggle(next = !isOpen) {
    if (next === isOpen) return;
    isOpen = next;
    lastDirection = { x: 0, y: 0 };
    stick.releaseFirst();
    // Start on the held item.
    tapped = "";
    if (isOpen) {
      selected = Math.max(
        0,
        stacks.findIndex((s) => s.kind === heldKind),
      );
      selectedKind = stacks[selected]?.kind ?? "";
    }
    onOpenChange();
  }

  /** Make the selected stack the held item. */
  function confirm() {
    const stack = stacks[selected];
    if (stack) onHold(stack.kind);
  }

  /** @param {number} dx @param {number} dy */
  function move(dx, dy) {
    selected = stepInventorySelection(selected, stacks.length, dx, dy, columns);
    selectedKind = stacks[selected]?.kind ?? "";
    tapped = "";
  }

  return {
    get isOpen() {
      return isOpen;
    },
    toggle,
    confirm,
    move,
    drop() {
      const stack = stacks[selected];
      if (stack) onDrop?.(stack.kind);
    },
    /** @param {number} count */
    fit(count) {
      columns = count;
    },
    /**
     * Take the current stacks and held item. Cheap to call every frame.
     * @param {Stack[]} nextStacks @param {string} nextHeld
     */
    update(nextStacks, nextHeld) {
      stacks = nextStacks;
      heldKind = nextHeld;
      const retained = stacks.findIndex((stack) => stack.kind === selectedKind);
      selected = retained >= 0
        ? retained
        : Math.max(0, Math.min(selected, stacks.length - 1));
      selectedKind = stacks[selected]?.kind ?? "";
    },
    /**
     * Step the selection from a look or D-pad direction. A direction steps when
     * it first points and again every `REPEAT_MS` while it stays.
     * @param {{x:number,y:number}} direction @param {number} nowMs
     */
    steer(direction, nowMs) {
      if (!isOpen) return;
      if (!direction.x && !direction.y) {
        lastDirection = direction;
        return;
      }
      const same = direction.x === lastDirection.x &&
        direction.y === lastDirection.y;
      if (same && nowMs - lastStep < REPEAT_MS) return;
      lastDirection = direction;
      lastStep = nowMs;
      move(direction.x, direction.y);
    },
    /**
     * Step the selection from a gamepad stick by the shared stick step rule.
     * @param {{x:number,y:number}} direction @param {number} nowMs
     */
    steerStick(direction, nowMs) {
      if (!isOpen) return;
      const step = stick.update(direction, nowMs);
      if (!step) return;
      move(step.x, step.y);
    },
    /** @param {string} kind */
    tap(kind) {
      const index = stacks.findIndex((stack) => stack.kind === kind);
      if (index < 0) return;
      selected = index;
      selectedKind = kind;
      if (tapped === kind) {
        tapped = "";
        confirm();
      } else tapped = kind;
    },
    get selected() {
      return selected;
    },
    get stacks() {
      return stacks;
    },
    get held() {
      return heldKind;
    },
  };
}
