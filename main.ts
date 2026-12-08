import { env } from "node:process";
import { createApp } from "./src/server/app.ts";
import { serveLocal } from "./src/server/local-server.ts";
import { createRelay } from "./src/server/relay.ts";
import { openXirsys } from "./src/server/signaling.ts";

const provider = openXirsys();
const relay = provider ? undefined : createRelay();
const server = serveLocal({
  port: Number(env.PORT ?? 8000),
  fetch: createApp(undefined, undefined, { provider, relay }),
  relay,
});
console.log(`Listening on ${server.url}`);
