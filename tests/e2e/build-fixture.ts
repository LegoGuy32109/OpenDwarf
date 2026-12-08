import { readFile } from "node:fs/promises";

const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".png": "image/png",
};
/** Serve the build's files like jsDelivr does: another origin, with CORS. */
export function serveBuildAssets() {
  return Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      const roots: Record<string, string> = {
        "/assets/": "public",
        "/css/": "public",
        "/js/": "public",
        "/src/": ".",
      };
      const root = Object.keys(roots).find((prefix) => path.startsWith(prefix));
      if (!root || path.includes("..")) {
        return new Response("Not found", { status: 404 });
      }
      try {
        const body = await readFile(`${roots[root]}${path}`);
        const extension = path.slice(path.lastIndexOf("."));
        return new Response(body, {
          headers: {
            "content-type": TYPES[extension] ?? "application/octet-stream",
            "access-control-allow-origin": "*",
          },
        });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    },
  });
}

/** Pass API calls to the game server, which also runs the local relay. */
export function proxyBuildApi(request: Request, origin: string) {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  headers.delete("host");
  return fetch(`${origin}${url.pathname}${url.search}`, {
    method: request.method,
    headers,
    body: request.body,
  });
}
