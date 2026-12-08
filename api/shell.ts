import { createHostedApp } from "../src/server/app.ts";

const serve = createHostedApp();

export default {
  fetch(request: Request) {
    const url = new URL(request.url);
    const path = url.searchParams.get("__od_shell_path");
    if (path === null) return serve(request);

    // Keep the public origin and query parameters for join links and media.
    if (url.pathname === "/api/shell") url.pathname = path;
    url.searchParams.delete("__od_shell_path");
    return serve(new Request(url, request));
  },
};
