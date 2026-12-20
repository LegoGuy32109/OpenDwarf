// @ts-check
// Independent schemas for player control commands.
import {
  counter,
  finite,
  identifier,
  MAX_COORD,
  record,
} from "./wire-parse.js";
import { WORLD_TOP } from "./terrain.js";
import { isItemKind } from "./items.js";
import { decodeStacks } from "./items-wire.js";
import { MAX_HOTBAR_SLOTS } from "./hotbar.js";

/** @param {unknown} value @param {number} min @param {number} max */
const integer = (value, min, max) =>
  Number.isInteger(value) && finite(value, min, max);
/** @param {Record<string,unknown>} value */
function coordinates(value) {
  return integer(value.x, -MAX_COORD, MAX_COORD) &&
    integer(value.y, -MAX_COORD, MAX_COORD) && integer(value.z, 0, WORLD_TOP);
}
/** @param {Record<string,unknown>} value */
function move(value) {
  return counter(value.sequence) && integer(value.dx, -1, 1) &&
    integer(value.dy, -1, 1);
}
/** @param {unknown} value @param {number} length */
const text = (value, length) =>
  typeof value === "string" && value.length <= length;
/** A spoken sale names one ore kind or all ore. @param {unknown} value */
const saleRequest = (value) =>
  record(value) && (value.all === true || identifier(value.kind, 24));
/** @type {Record<string,(value:Record<string,unknown>)=>boolean>} */
const RULES = {
  input: (value) =>
    move(value) &&
    (value.sprint === undefined || typeof value.sprint === "boolean"),
  move,
  cancel: (value) => counter(value.sequence),
  mine: coordinates,
  "mine-hold": coordinates,
  throw: (value) =>
    integer(value.dx, -1, 1) && integer(value.dy, -1, 1) &&
    (value.dx !== 0 || value.dy !== 0) &&
    Object.keys(value).every((key) => ["type", "dx", "dy"].includes(key)),
  place: coordinates,
  "mine-cancel": () => true,
  pickup: (value) =>
    isItemKind(value.kind) && coordinates(value) &&
    (value.request === undefined || counter(value.request)) &&
    (value.count === undefined || integer(value.count, 1, 9999)) &&
    (value.stamp === undefined || counter(value.stamp)) &&
    (value.source === undefined || identifier(value.source)),
  drop: (value) => isItemKind(value.kind) && counter(value.request),
  trade: (value) =>
    identifier(value.npc) && counter(value.revision) &&
    decodeStacks(value.give) !== null && decodeStacks(value.take) !== null,
  hold: (value) => isItemKind(value.kind),
  "hotbar-select": (value) => integer(value.slot, 0, MAX_HOTBAR_SLOTS - 1),
  "hotbar-assign": (value) =>
    integer(value.slot, 0, MAX_HOTBAR_SLOTS - 1) && isItemKind(value.kind),
  "sword-prepare": () => true,
  "sword-aim": (value) => typeof value.active === "boolean",
  "sword-cancel": () => true,
  "sword-release": (value) =>
    value.octant === null || integer(value.octant, 0, 7),
  talk: (value) =>
    identifier(value.npc) && identifier(value.choice, 24) &&
    (value.sale === undefined || saleRequest(value.sale)),
  mode: (value) => value.mode === "entity" || value.mode === "master",
  typing: (value) => typeof value.typing === "boolean",
  message: (value) => text(value.text, 240),
  nick: (value) => text(value.name, 24),
  ping: (value) => identifier(value.id),
  pong: (value) => identifier(value.id),
  resync: () => true,
};
/** Control commands have small, independent schemas. No number coercion.
 * @param {unknown} value @returns {Record<string,unknown>|null}
 */
export function decodeControl(value) {
  if (
    !record(value) || typeof value.type !== "string" ||
    !Object.hasOwn(RULES, value.type)
  ) return null;
  return RULES[value.type](value) ? value : null;
}
