import { test } from "bun:test";
import { assertEquals } from "@std/assert";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { pullSfx } from "../../scripts/pull-sfx.ts";

test("the local SFX pull verifies downloads and preserves local files", async () => {
  const root = await mkdtemp(join(tmpdir(), "od-pull-sfx-"));
  const dir = pathToFileURL(`${root}/`);
  const bytes = "sample data";
  const hash = Bun.MD5.hash(bytes, "hex").slice(0, 12);
  const files = [
    "installed",
    "edited",
    "missing",
    "corrupt",
    "offline",
    "large",
    "race",
  ];
  const requested: string[] = [];
  try {
    await mkdir(new URL("index/", dir));
    await mkdir(new URL("sfx/", dir));
    await Bun.write(
      new URL("index/sfx.v1.json", dir),
      JSON.stringify({
        samples: files.map((name) => ({ key: `sfx/${name}.ogg`, hash })),
      }),
    );
    await Bun.write(new URL("sfx/installed.ogg", dir), bytes);
    await Bun.write(new URL("sfx/edited.ogg", dir), "local edit");

    const results = await pullSfx(dir, async (url) => {
      const request = new URL(url);
      assertEquals(request.origin, "https://od.joshhale.me");
      assertEquals(request.searchParams.get("v"), hash);
      const filename = request.pathname.replace("/media/sfx/", "");
      requested.push(filename);
      if (filename === "corrupt.ogg") return new Response("wrong sample");
      if (filename === "offline.ogg") throw new Error("Offline");
      if (filename === "large.ogg") {
        return new Response(new Uint8Array(2_000_000));
      }
      if (filename === "race.ogg") {
        await Bun.write(new URL("sfx/race.ogg", dir), "new local file");
      }
      return new Response(bytes);
    });

    assertEquals(results, { downloaded: 1, unavailable: 3, modified: 1 });
    assertEquals(requested.sort(), [
      "corrupt.ogg",
      "large.ogg",
      "missing.ogg",
      "offline.ogg",
      "race.ogg",
    ]);
    assertEquals(
      await readFile(new URL("sfx/missing.ogg", dir), "utf8"),
      bytes,
    );
    assertEquals(
      await readFile(new URL("sfx/edited.ogg", dir), "utf8"),
      "local edit",
    );
    assertEquals(
      await readFile(new URL("sfx/race.ogg", dir), "utf8"),
      "new local file",
    );
    assertEquals((await readdir(new URL("sfx/", dir))).sort(), [
      "edited.ogg",
      "installed.ogg",
      "missing.ogg",
      "race.ogg",
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
