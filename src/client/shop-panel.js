// @ts-check
import { COIN } from "../shared/items.js";
import { coinsIn, tradePrice, tradeTotal } from "../shared/shop.js";
import { TRADER_CHOICES } from "../shared/npc-conversation.js";
import { createStickStepper } from "./stick-step.js";

/** @typedef {import('../shared/items.js').Stack} Stack */
/** @typedef {{npc:string,revision:number,give:Stack[],take:Stack[]}} Offer */
/** @typedef {{kind:string,count:number,offered:number,price:number}} TradeRow */
/** @typedef {{columns:{rows:TradeRow[],scroll:number,total:number}[],side:number,selected:number,editing:boolean,offerFocused:boolean,pending:boolean}} TradeView */

/** @param {readonly Stack[]} stacks */
function eligible(stacks) {
  return [
    { kind: COIN, count: coinsIn(stacks) },
    ...stacks.filter((stack) => stack.kind !== COIN && tradePrice(stack.kind)),
  ];
}

/**
 * @param {object} options
 * @param {(npcId:string,choice:string)=>void} options.talk
 * @param {(offer:Offer)=>void} [options.offer]
 * @param {(text:string)=>void} options.flash
 * @param {()=>void} [options.onOpenChange]
 */
export function createShopPanel({ talk, offer, flash, onOpenChange }) {
  /** @type {"conversation"|"items"} */
  let level = "conversation";
  /** @type {{id:string,name:string}|null} */
  let npc = null;
  let choice = 0;
  let choiceScroll = 0;
  let choiceCapacity = TRADER_CHOICES.length;
  let open = false;
  let side = 0;
  let selected = 0;
  let editing = false;
  let offerFocused = false;
  let pending = false;
  let revision = -1;
  let currentRevision = -1;
  let capacity = 5;
  let scroll = [0, 0];
  let rebase = false;
  /** @type {Stack[][]} */
  let owned = [eligible([]), eligible([])];
  const draft = [new Map(), new Map()];
  const stick = createStickStepper();
  const directions = createStickStepper();

  function clear() {
    draft.forEach((column) => column.clear());
    revision = currentRevision;
    editing = false;
  }

  function revealChoice() {
    choiceScroll = Math.min(
      choice,
      Math.max(choiceScroll, choice - choiceCapacity + 1),
    );
  }

  function reveal() {
    if (capacity === 1) {
      scroll[side] = selected;
      return;
    }
    if (selected === 0) return;
    scroll[side] = Math.max(
      0,
      Math.min(
        selected - 1,
        Math.max(
          scroll[side],
          selected - capacity + 1,
        ),
      ),
    );
  }

  function close() {
    const wasOpen = open;
    open = false;
    pending = false;
    clear();
    if (wasOpen) onOpenChange?.();
  }

  /** @param {number} column @returns {Stack[]} */
  function offered(column) {
    return [...draft[column]].filter(([, count]) => count > 0)
      .map(([kind, count]) => ({ kind, count }));
  }

  function submit() {
    if (!npc || pending) return;
    if (revision < 0) return flash("Trader stock unavailable");
    if (!offer) return;
    pending = true;
    offer({ npc: npc.id, revision, give: offered(0), take: offered(1) });
  }

  function confirm() {
    if (level === "conversation") {
      const entry = TRADER_CHOICES[choice];
      if (npc) talk(npc.id, entry.id);
      if (entry.id === "sell") {
        level = "items";
        side = selected = 0;
        scroll = [0, 0];
        offerFocused = false;
        clear();
        stick.releaseFirst();
        directions.releaseFirst();
      }
    } else if (offerFocused) submit();
    else editing = !editing;
  }

  /** @param {number|"all"} delta @param {"single"|"five"|"percent"} [size] */
  function adjust(delta, size = "single") {
    const stack = owned[side][selected];
    if (!stack || pending) return;
    const amount = draft[side].get(stack.kind) ?? 0;
    const step = size === "percent"
      ? Math.max(1, Math.round(stack.count / 5))
      : size === "five"
      ? 5
      : 1;
    const count = delta === "all"
      ? (amount === stack.count ? 0 : stack.count)
      : Math.max(0, Math.min(stack.count, amount + delta * step));
    if (!count) draft[side].delete(stack.kind);
    else draft[side].set(stack.kind, count);
    if (delta === "all") editing = false;
  }

  /** @param {number} dy @param {number} [dx] @param {"single"|"five"|"percent"} [size] */
  function move(dy, dx = 0, size = "single") {
    if (level === "conversation") {
      if (dy) {
        choice = (choice + dy + TRADER_CHOICES.length) % TRADER_CHOICES.length;
        revealChoice();
      }
      return;
    }
    if (offerFocused) {
      if (dy > 0) {
        offerFocused = false;
        selected = 0;
        reveal();
      }
      return;
    }
    if (dy) {
      if (dy < 0 && selected === 0 && !editing) offerFocused = true;
      else {selected = Math.max(
          0,
          Math.min(selected + dy, owned[side].length - 1),
        );}
      reveal();
    } else if (dx) {
      if (editing) adjust(Math.sign(dx), size);
      else {
        side = dx > 0 ? 1 : 0;
        selected = Math.max(0, Math.min(selected, owned[side].length - 1));
        reveal();
      }
    }
  }

  return {
    isOpen: () => open,
    /** @param {number} [direction] @param {{id:string,name:string}} [trader] */
    open(direction = 0, trader) {
      const wasOpen = open;
      if (npc?.id !== trader?.id) {
        currentRevision = -1;
        owned[1] = eligible([]);
      }
      npc = trader ?? null;
      level = "conversation";
      choice = 0;
      choiceScroll = 0;
      open = true;
      if (direction) directions.releaseFirst();
      stick.releaseFirst();
      clear();
      if (!wasOpen) onOpenChange?.();
    },
    close,
    back() {
      if (level === "items") {
        pending = false;
        clear();
        level = "conversation";
        revealChoice();
      } else close();
    },
    get level() {
      return level;
    },
    get npc() {
      return npc;
    },
    get choices() {
      return TRADER_CHOICES.map((entry, index) => ({
        name: `talk:${entry.id}`,
        text: entry.line,
        on: index === choice,
      }));
    },
    get selected() {
      return `talk:${TRADER_CHOICES[choice].id}`;
    },
    get scroll() {
      return choiceScroll;
    },
    /** @returns {TradeView} */
    get trade() {
      return {
        columns: owned.map((stacks, column) => ({
          rows: stacks.map(({ kind, count }) => ({
            kind,
            count,
            price: tradePrice(kind),
            offered: draft[column].get(kind) ?? 0,
          })),
          scroll: scroll[column],
          total: tradeTotal(offered(column)),
        })),
        side,
        selected,
        editing,
        offerFocused,
        pending,
      };
    },
    /** @param {readonly Stack[]} inventory @param {import('../shared/shop.js').TraderStock} [stock] */
    update(inventory, stock) {
      const kind = owned[side][selected]?.kind;
      owned = [eligible(inventory), eligible(stock?.stacks ?? [])];
      currentRevision = stock?.revision ?? -1;
      if ((!draft[0].size && !draft[1].size && !pending) || rebase) {
        revision = currentRevision;
        rebase = false;
      }
      owned.forEach((stacks, column) => {
        for (const [kind, offered] of draft[column]) {
          const count = stacks.find((stack) => stack.kind === kind)?.count ?? 0;
          if (!count) draft[column].delete(kind);
          else if (count < offered) draft[column].set(kind, count);
        }
      });
      const retained = owned[side].findIndex((stack) => stack.kind === kind);
      selected = retained < 0
        ? Math.min(selected, owned[side].length - 1)
        : retained;
    },
    /** @param {boolean} ok */
    settled(ok) {
      if (!pending) return;
      pending = false;
      if (ok) clear();
      rebase = true;
    },
    clear,
    submit,
    adjust,
    move,
    confirm,
    toggleAll() {
      if (!offerFocused) adjust("all");
    },
    /** @param {{x:number,y:number}|number} direction @param {number} now */
    steerStick(direction, now) {
      const step = stick.update(
        typeof direction === "number" ? { x: 0, y: direction } : direction,
        now,
      );
      if (open && step) move(step.y, step.x);
    },
    /** @param {{x:number,y:number}|number} direction @param {number} now */
    steer(direction, now) {
      const step = directions.update(
        typeof direction === "number" ? { x: 0, y: direction } : direction,
        now,
      );
      if (open && step) move(step.y, step.x);
    },
    /** @param {string} name */
    tapRow(name) {
      if (level === "conversation") {
        const index = TRADER_CHOICES.findIndex((entry) =>
          `talk:${entry.id}` === name
        );
        if (index < 0) return;
        choice = index;
        confirm();
        return;
      }
      const column = name.startsWith("1:") ? 1 : 0;
      const index = owned[column].findIndex((stack) =>
        stack.kind === name.slice(2)
      );
      if (index < 0) return;
      side = column;
      selected = index;
      editing = false;
      offerFocused = false;
    },
    /** @param {number} rowsShown */
    fit(rowsShown) {
      if (level === "conversation") {
        if (choiceCapacity !== rowsShown) {
          choiceCapacity = Math.max(1, rowsShown);
          revealChoice();
        }
        return;
      }
      if (capacity === rowsShown) return;
      capacity = Math.max(1, rowsShown);
      reveal();
    },
    /** @param {number} step @param {number} [column] */
    scrollBy(step, column = side) {
      if (level === "conversation") {
        choiceScroll = Math.max(
          0,
          Math.min(choiceScroll + step, TRADER_CHOICES.length - choiceCapacity),
        );
        return;
      }
      scroll[column] = Math.max(
        0,
        Math.min(
          scroll[column] + step,
          Math.max(0, owned[column].length - capacity),
        ),
      );
    },
  };
}
