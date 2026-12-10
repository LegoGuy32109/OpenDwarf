// @ts-check
import { cancelPendingAction } from "./action-cancellation.js";
import { notify } from "./client-actions.js";
import { NATURAL_TERRAIN_TEXTURES } from "../shared/surface.js";

/** @typedef {import('./client-context.js').Context} Context */
/** @typedef {import('./terrain-palette.js').Shade} Shade */
/**
 * @typedef {{
 *   terrainPalette: () => Shade[] | undefined,
 *   terrainPalettePreview: (palette: Shade[], frame: number) => ImageData | undefined,
 *   applyTerrainPalette: (palette: Shade[]) => void,
 * }} PaletteRenderer
 */

/** @type {WeakMap<Context,PaletteRenderer>} */
const renderers = new WeakMap();

/** @param {Context} ctx @param {PaletteRenderer} renderer */
export function bindPaletteEditor(ctx, renderer) {
  renderers.set(ctx, renderer);
}

/** @param {Shade} shade */
const hex = (shade) =>
  "#" + shade.map((value) => value.toString(16).padStart(2, "0")).join("");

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
  const apply = document.createElement("button");
  apply.textContent = "Apply";
  const copy = document.createElement("button");
  copy.textContent = "Copy applied palette";

  const preview = document.createElement("canvas");
  preview.className = "terrain-palette-preview";
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", "Stone preview");
  const previewContext = preview.getContext("2d");
  const texture = document.createElement("select");
  for (const [frame, name] of NATURAL_TERRAIN_TEXTURES.entries()) {
    const option = document.createElement("option");
    option.value = String(frame);
    option.textContent = name[0].toUpperCase() + name.slice(1);
    texture.append(option);
  }
  texture.addEventListener("change", drawPreview);
  function drawPreview() {
    const pixels = renderer.terrainPalettePreview(
      shades,
      Number(texture.value),
    );
    if (!pixels || !previewContext) return;
    preview.width = pixels.width;
    preview.height = pixels.height;
    previewContext.putImageData(pixels, 0, 0);
  }

  const channels = document.createElement("div");
  channels.className = "terrain-palette-channels";
  let selected = 0;
  const inputs = ["Red", "Green", "Blue"].map((name, channel) => {
    const label = document.createElement("label");
    label.textContent = name;
    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = "255";
    input.step = "1";
    input.required = true;
    input.addEventListener("input", () => {
      apply.disabled = inputs.some((field) => !field.validity.valid);
      if (!input.validity.valid) return;
      shades[selected][channel] = input.valueAsNumber;
      buttons[selected].style.backgroundColor = hex(shades[selected]);
      drawPreview();
    });
    label.append(input);
    channels.append(label);
    return input;
  });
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
    inputs.forEach((input, channel) => {
      input.value = String(shades[selected][channel]);
    });
    apply.disabled = false;
  }
  select(0);
  drawPreview();
  apply.addEventListener("click", () => {
    renderer.applyTerrainPalette(shades);
  });
  copy.addEventListener("click", () => {
    void copyPalette(ctx, renderer);
  });
  const actions = document.createElement("div");
  actions.className = "terrain-palette-actions";
  actions.append(apply, copy, closeButton(dialog));
  const sample = document.createElement("label");
  sample.className = "terrain-palette-sample";
  sample.append("Preview texture", texture);
  const previewRow = document.createElement("div");
  previewRow.className = "terrain-palette-preview-row";
  previewRow.append(preview, sample);
  dialog.append(title, previewRow, swatches, channels, actions);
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
