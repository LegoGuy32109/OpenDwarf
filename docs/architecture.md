# Runtime architecture

For session lifetime, world time, recipes and randomness, read
[what a world remembers](engine-behavior.md).

## Runtime

The browser runs the WebGL2 client and loads plain JavaScript modules directly.
The default world connects two playable planes through the
[tutorial stairwell](features/tutorial-dungeon.md#stair-exit). The underlying
chunks retain eight levels for storage and streaming.

## The pieces

- **World host.** One browser tab owns the world, advances it on a fixed tick,
  and validates every guest action
  ([ADR 0001](decisions.md#browser-hosted-sessions-0001)). See
  [world and terrain](features/world-and-terrain.md),
  [movement](features/movement.md), [sight](features/sight.md),
  [mining and items](features/mining-and-items.md),
  [inventory and shop](features/inventory-and-shop.md), and
  [chat](features/chat.md).
- **Guests.** Joining tabs send intents over WebRTC and draw what the host
  sends. See [networking](features/networking.md) and
  [controls and UI](features/controls-and-ui.md).
- **Shell.** The Bun shell in `main.ts` and `src/server/` hands out signaling
  and ICE credentials, records sessions in Turso, and serves builds. See
  [sessions and signaling](features/sessions-and-signaling.md),
  [shell and builds](features/shell-and-builds.md), and the
  [admin dashboard](features/admin-dashboard.md).
- **Builds.** A pushed commit is a build the shell serves from jsDelivr, and
  main is the latest promotion
  ([ADR 0004](decisions.md#build-promotion-0004)).

## Code

- `src/client/`: browser input, WebGL2 rendering, and WebRTC networking.
- `src/shared/`: world rules and move intent validation. Plain JavaScript with
  JSDoc types runs in the browser without compilation.
- `src/server/`: Bun TypeScript routes for static files, live sessions, session
  channels for signaling, ICE servers, and the local signaling relay.
- `public/`: the page (a canvas and a hidden live region), a small stylesheet,
  the browser entrypoint, and texture atlases.
- `tests/`: unit tests in `shared`, `client`, `server`, and `lint`, and browser
  tests in `e2e` (see [testing and evidence](features/testing-and-evidence.md)).

## Further reading

Use the [documentation guide](README.md) for accepted decisions, feature rules,
design proposals and evidence. The [worker primer](worker-primer.md) maps
changes to source modules.
