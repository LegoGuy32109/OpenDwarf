import { type Relay, type RelayConnection } from "./relay.ts";

interface LocalServerOptions {
  port: number;
  hostname?: string;
  fetch: (
    request: Request,
    info?: { remoteAddr?: { hostname?: string } },
  ) => Response | Promise<Response>;
  relay?: Relay;
}

interface RelaySocketData {
  token: string;
  connection?: RelayConnection;
}

/** Serve the local HTTP app and the optional WebSocket relay on the same port. */
export function serveLocal(
  { port, hostname, fetch, relay }: LocalServerOptions,
) {
  return Bun.serve<RelaySocketData>({
    port,
    hostname,
    fetch(request, server) {
      if (
        relay && request.method === "GET" &&
        request.headers.get("upgrade")?.toLowerCase() === "websocket"
      ) {
        const match = /^\/v2\/([a-zA-Z0-9_-]{8,80})$/.exec(
          new URL(request.url).pathname,
        );
        if (
          match && server.upgrade(request, { data: { token: match[1] } })
        ) return undefined;
      }
      const ip = server.requestIP(request);
      return fetch(request, ip ? { remoteAddr: { hostname: ip.address } } : {});
    },
    websocket: {
      idleTimeout: 0,
      open(socket) {
        const connection = relay?.connect(socket.data.token, socket);
        if (connection) socket.data.connection = connection;
        else socket.close(4401, "invalid token");
      },
      message(socket, message) {
        socket.data.connection?.receive(message);
      },
      close(socket) {
        socket.data.connection?.disconnect();
      },
    },
  });
}
