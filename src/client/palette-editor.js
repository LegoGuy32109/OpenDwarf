// @ts-check
import { cancelPendingAction } from "./action-cancellation.js";
import { notify } from "./context.js";

/** @typedef {import('./client-context.js').Context} Context */
/** @typedef {import('./terrain-palette.js').Shade} Shade */
/** @typedef {Pick<Awaited<ReturnType<typeof import('./render.js').createRenderer>>, "terrainPalette"|"applyTerrainPalette">} PaletteRenderer */

/** @type {WeakMap<Context,PaletteRenderer>} */
const renderers = new WeakMap();

/** @param {Context} ctx @param {PaletteRenderer} renderer */
export function bindPaletteEditor(ctx, renderer) {
  renderers.set(ctx, renderer);
}

/** @param {Shade} shade */
const hex = (shade) =>
  "#" + shade.map((value) => value.toString(16).padStart(2, "0")).join("");

/** @param {string} color @returns {Shade} */
const rgb = (color) => [
  Number.parseInt(color.slice(1, 3), 16),
  Number.parseInt(color.slice(3, 5), 16),
  Number.parseInt(color.slice(5, 7), 16),
];

/** @param {Context} ctx @param {PaletteRenderer} renderer */
async function copyPalette(ctx, renderer) {
  const shades = renderer.terrainPalette();
  if (!shades) return;
  const json = JSON.stringify({ version: 1, shades }, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    notify(ctx, "Stone palette copied");
  } catch {
    const dialog = document.createElement("dialog");
    dialog.className = "terrain-palette";
    dialog.setAttribute("aria-label", "Copy stone palette");
    const field = document.createElement("textarea");
    field.value = json;
    field.readOnly = true;
    field.setAttribute("aria-label", "Stone palette JSON");
    dialog.append(field, closeButton(dialog));
    mountDialog(ctx, dialog);
    field.select();
  }
}

/** @param {HTMLDialogElement} dialog */
function closeButton(dialog) {
  const button = document.createElement("button");
  button.textContent = "Close";
  button.addEventListener("click", () => dialog.close());
  return button;
}

/** @param {Context} ctx @param {HTMLDialogElement} dialog */
function mountDialog(ctx, dialog) {
  cancelPendingAction(ctx);
  ctx.held.clear();
  ctx.pressed.clear();
  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

/** @param {Context} ctx @param {PaletteRenderer} renderer @param {Shade[]} shades */
function openEditor(ctx, renderer, shades) {
  const dialog = document.createElement("dialog");
  dialog.className = "terrain-palette";
  dialog.setAttribute("aria-label", "Stone palette");
  const title = document.createElement("h2");
  title.textContent = "Stone palette";
  const swatches = document.createElement("div");
  swatches.className = "terrain-swatches";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.setAttribute("aria-label", "Shade color");
  const apply = document.createElement("button");
  apply.textContent = "Apply";
  const copy = document.createElement("button");
  copy.textContent = "Copy applied palette";

  let selected = 0;
  const buttons = shades.map((shade, i) => {
    const button = document.createElement("button");
    button.textContent = String(i + 1);
    button.setAttribute("aria-label", `Shade ${i + 1}`);
    button.style.backgroundColor = hex(shade);
    button.addEventListener("click", () => select(i));
    swatches.append(button);
    return button;
  });
  /** @param {number} index */
  function select(index) {
    buttons[selected].setAttribute("aria-pressed", "false");
    selected = index;
    buttons[selected].setAttribute("aria-pressed", "true");
    picker.value = hex(shades[selected]);
  }
  select(0);
  picker.addEventListener("input", () => {
    shades[selected] = rgb(picker.value);
    buttons[selected].style.backgroundColor = picker.value;
  });
  apply.addEventListener("click", () => {
    renderer.applyTerrainPalette(shades);
    dialog.close();
  });
  copy.addEventListener("click", () => {
    dialog.close();
    void copyPalette(ctx, renderer);
  });
  const actions = document.createElement("div");
  actions.className = "terrain-palette-actions";
  actions.append(picker, apply, copy, closeButton(dialog));
  dialog.append(title, swatches, actions);
  mountDialog(ctx, dialog);
}

/** @param {Context} ctx @param {string} command */
export function paletteCommand(ctx, command) {
  if (command !== "/palette" && command !== "/palette export") return false;
  const renderer = renderers.get(ctx);
  const shades = renderer?.terrainPalette();
  if (!renderer || !shades) notify(ctx, "Stone palette unavailable");
  else if (command === "/palette export") void copyPalette(ctx, renderer);
  else openEditor(ctx, renderer, shades);
  return true;
}
