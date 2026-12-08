// Send the installed shell's terminal before any promotion, GitHub, or CDN wait.
// The selected commit still owns its complete game page, including older builds.
import { readFile } from "node:fs/promises";
import { shellRoot } from "./files.ts";

let template: Promise<string> | undefined;

export async function loadingPage(): Promise<Response> {
  template ??= readFile(new URL("public/index.html", shellRoot), "utf8");
  const source = await template;
  const html = source
    .replace('<html lang="en">', '<html lang="en" data-shell="true">')
    .replace(/<!-- game-assets:start -->[\s\S]*?<!-- game-assets:end -->/, "");
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    },
  });
}
