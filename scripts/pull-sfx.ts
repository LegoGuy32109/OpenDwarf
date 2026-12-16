import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { mediaKey } from "../src/server/media.ts";

const MEDIA = new URL("../media/", import.meta.url);
const PUBLIC_MEDIA = "https://od.joshhale.me/media/";
const DOWNLOAD_LIMIT = 6;
const DOWNLOAD_TIMEOUT_MS = 10_000;
const MAX_SAMPLE_BYTES = 1_048_576;

type Sample = { key: string; hash: string };

function encodeKey(key: string): string {
  return key.split("/").map(encodeURIComponent).join("/");
}

function isSample(value: unknown): value is Sample {
  return value !== null && typeof value === "object" &&
    "key" in value && typeof value.key === "string" &&
    value.key.startsWith("sfx/") && value.key.endsWith(".ogg") &&
    mediaKey(`/media/${encodeKey(value.key)}`) === value.key &&
    "hash" in value && typeof value.hash === "string" &&
    /^[0-9a-f]{12}$/.test(value.hash);
}

function matchesHash(bytes: Uint8Array, hash: string): boolean {
  return Bun.MD5.hash(bytes, "hex").slice(0, 12) === hash;
}

async function sampleBytes(response: Response): Promise<Uint8Array> {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`HTTP ${response.status}`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > MAX_SAMPLE_BYTES) throw new Error("Sample is too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

/** Publish a complete sample without replacing a file an editor or another pull created. */
async function installSample(file: URL, bytes: Uint8Array): Promise<boolean> {
  const dir = new URL("./", file);
  await mkdir(dir, { recursive: true });
  const temp = new URL(`.pull-sfx-${crypto.randomUUID()}`, dir);
  try {
    await writeFile(temp, bytes, { flag: "wx" });
    await link(temp, file);
    return true;
  } catch (error) {
    if (hasCode(error, "EEXIST")) return false;
    throw error;
  } finally {
    await rm(temp, { force: true });
  }
}

export async function pullSfx(
  media = MEDIA,
  get: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const index: unknown = await Bun.file(new URL("index/sfx.v1.json", media))
    .json();
  if (
    !index || typeof index !== "object" || !("samples" in index) ||
    !Array.isArray(index.samples)
  ) {
    throw new Error("Expected a samples array");
  }
  const samples: unknown[] = index.samples;

  const results = { downloaded: 0, unavailable: 0, modified: 0 };
  const missing: Sample[] = [];
  await Promise.all(samples.map(async (sample) => {
    if (!isSample(sample)) {
      results.unavailable++;
      return;
    }
    try {
      const bytes = await readFile(new URL(encodeKey(sample.key), media));
      if (!matchesHash(bytes, sample.hash)) results.modified++;
    } catch (error) {
      if (hasCode(error, "ENOENT")) missing.push(sample);
      else results.unavailable++;
    }
  }));

  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  await Promise.all(
    Array.from(
      { length: Math.min(missing.length, DOWNLOAD_LIMIT) },
      async () => {
        for (let sample = missing.pop(); sample; sample = missing.pop()) {
          try {
            signal.throwIfAborted();
            const path = encodeKey(sample.key);
            const response = await get(
              `${PUBLIC_MEDIA}${path}?v=${sample.hash}`,
              { signal },
            );
            const bytes = await sampleBytes(response);
            if (!matchesHash(bytes, sample.hash)) {
              throw new Error(
                "Hash mismatch",
              );
            }
            if (await installSample(new URL(path, media), bytes)) {
              results
                .downloaded++;
            }
          } catch {
            results.unavailable++;
          }
        }
      },
    ),
  );
  return results;
}

if (import.meta.main && !process.env.OD_MEDIA_DIR) {
  try {
    const { downloaded, unavailable, modified } = await pullSfx();
    if (downloaded) console.log(`Downloaded ${downloaded} sound effects.`);
    if (modified) {
      console.warn(
        `Kept ${modified} local sound effects with different hashes.`,
      );
    }
    if (unavailable) {
      console.warn(
        `${unavailable} indexed sound effects could not be verified or downloaded. Run bun run media:pull-sfx to retry.`,
      );
    }
  } catch {
    console.warn("Could not read the local sound effects index.");
  }
}
