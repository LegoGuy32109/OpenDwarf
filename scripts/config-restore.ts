import { readFile, writeFile } from "node:fs/promises";

/** Restore a local config file rewritten by a CLI, and report whether it changed. */
export async function restoreConfig(path: URL, before: Uint8Array) {
  const after = await readFile(path);
  const changed = before.length !== after.length ||
    before.some((byte, index) => byte !== after[index]);
  if (changed) await writeFile(path, before);
  return { changed, afterBytes: after.length };
}
