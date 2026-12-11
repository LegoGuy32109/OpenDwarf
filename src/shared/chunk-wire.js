// @ts-check

import {
  CHUNK_CELLS,
  chunkOreStyles,
  parseChunkKey,
  setChunkCell,
} from "./terrain.js";
import { COAL, MAX_MATERIAL, ORE_STYLES } from "./materials.js";

/** @typedef {import('./terrain.js').ChunkData} ChunkData */

/** Chunks a state packet may carry; the packet cap bounds the real size. */
export const MAX_WIRE_CHUNKS = 1024;

/**
 * Run-length encode one chunk as base64 pairs of material and run length minus one.
 * Uniform and mostly uniform chunks stay small.
 * @param {ChunkData} data
 */
export function encodeChunk(data) {
  /** @type {number[]} */
  const bytes = [];
  let run = 0;
  for (let i = 1; i <= data.length; i++) {
    if (i < data.length && data[i] === data[i - 1] && i - run < 256) continue;
    bytes.push(data[i - 1], i - run - 1);
    run = i;
  }
  const materials = btoa(String.fromCharCode(...bytes));
  const styles = chunkOreStyles(data);
  if (!styles) return materials;
  const entries = [];
  for (let i = 0; i < styles.length; i++) {
    if (styles[i]) entries.push(i >> 8, i & 255, styles[i]);
  }
  return entries.length
    ? `${materials}.${btoa(String.fromCharCode(...entries))}`
    : materials;
}

/** @param {ChunkData} data @param {string} raw */
function applyOreStyles(data, raw) {
  if (!raw.length || raw.length % 3 || raw.length > CHUNK_CELLS * 3) {
    return false;
  }
  let previous = -1;
  for (let i = 0; i < raw.length; i += 3) {
    const index = (raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1);
    const style = raw.charCodeAt(i + 2);
    if (
      index <= previous || index >= CHUNK_CELLS ||
      data[index] < COAL || data[index] > MAX_MATERIAL || !style ||
      style > ORE_STYLES
    ) return false;
    setChunkCell(data, index, data[index], style);
    previous = index;
  }
  return true;
}

/** Return the chunk data, or null for a malformed or wrong-sized string. */
/** @param {unknown} value @returns {ChunkData|null} */
export function decodeChunk(value) {
  if (typeof value !== "string" || value.length > CHUNK_CELLS * 7 + 1) {
    return null;
  }
  const [materials, styles, extra] = value.split(".");
  if (extra !== undefined || materials.length > CHUNK_CELLS * 3) return null;
  let raw, oreStyles;
  try {
    raw = atob(materials);
    oreStyles = styles === undefined ? undefined : atob(styles);
  } catch {
    return null;
  }
  if (raw.length % 2) return null;
  const data = new Uint8Array(CHUNK_CELLS);
  let cell = 0;
  for (let i = 0; i < raw.length; i += 2) {
    const material = raw.charCodeAt(i);
    const length = raw.charCodeAt(i + 1) + 1;
    if (material > MAX_MATERIAL || cell + length > CHUNK_CELLS) return null;
    data.fill(material, cell, cell + length);
    cell += length;
  }
  if (
    cell !== CHUNK_CELLS ||
    (oreStyles !== undefined && !applyOreStyles(data, oreStyles))
  ) return null;
  return data;
}

/** @param {Map<string,ChunkData>} chunks @returns {Record<string,string>} */
export function encodeChunks(chunks) {
  /** @type {Record<string,string>} */
  const encoded = {};
  for (const [key, data] of chunks) encoded[key] = encodeChunk(data);
  return encoded;
}

/** Validate a whole chunk record, or return null without partial results. */
/** @param {unknown} value @returns {Map<string,ChunkData>|null} */
export function decodeChunks(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_WIRE_CHUNKS) return null;
  const chunks = new Map();
  for (const [key, encoded] of entries) {
    if (!parseChunkKey(key)) return null;
    const data = decodeChunk(encoded);
    if (!data) return null;
    chunks.set(key, data);
  }
  return chunks;
}

/**
 * Chunks one state packet may carry in `reveal` (ADR 0005). A chunk is at most
 * a few KB and usually about 500 characters, so a full packet stays far below
 * `MAX_PACKET_BYTES`.
 */
export const MAX_REVEAL_CHUNKS = 32;
