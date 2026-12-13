# Worker primer

What an agent needs before changing Open Dwarf. Read this instead of every doc;
use the [documentation guide](README.md) when your ticket crosses areas.

## Shape

- The game runs in the browser. One tab is the **world host**: it owns the world
  and validates every guest action. Guests send intents and draw what the host
  sends. See ADR 0001.
- The **shell** (`main.ts`, `src/server/`) serves builds, hands out signaling
  and ICE credentials, and records labels, sessions, and telemetry in Turso. It
  is deployed rarely. A push exposes a client preview. Production follows an explicit promotion (ADR 0004).
- Browser code is plain JavaScript with JSDoc types and no build step. Server
  code is Bun TypeScript.

## Where things are

| Area                              | Files                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ |
| World state, ticks, players       | `src/shared/world.js`, `locomotion.js`, `surface.js`                                                   |
| Terrain, chunks, materials        | `src/shared/terrain.js`, `materials.js`, `generation.js`, `spawn-room.js`, `chunk-wire.js`             |
| Mining, items, inventory, shop    | `src/shared/mining.js`, `items.js`, `held-item.js`, `shop.js`, `target.js`                             |
| Chat and hearing log              | `src/shared/chat.js`, `hearing-log.js`                                                                 |
| Network messages and validation   | `src/shared/protocol.js`, `wire.js`; host in `src/client/network-host.js`, guest in `network-guest.js` |
| Client startup and shared state   | `src/client/app.js` (wiring only), `context.js` (the `ctx` object, held-item and sale requests)        |
| Input and gamepad                 | `src/client/input.js` (handlers), `input-read.js` (directions)                                         |
| Interact, mining, pickup, placing | `src/client/interact.js`                                                                               |
| Chat typing and keyboard          | `src/client/chat-input.js`                                                                             |
| Panels, HUD view, drawn state     | `panels.js`, `ui-view.js`, `display.js`, `inventory-panel.js`, `shop-panel.js`, `pickup-grid.js`       |
| Hosting, joining, telemetry       | `src/client/session.js`; network in `network-host.js` and `network-guest.js`                           |
| Frame loop and camera             | `src/client/loop.js`; `harness.js` exposes `globalThis.__od`                                           |
| Drawing                           | `src/client/render.js` (WebGL2, bitmap font in `public/assets/font.png`)                               |
| Build routing, API, store         | `src/server/builds.ts`, `session-routes.ts`, `admin-api.ts`, `store.ts`, `migrations/`                 |
| Unit tests                        | `tests/shared`, `tests/client`, `tests/server`                                                         |
| Browser tests                     | `tests/e2e` (`?harness=1` loads the test layout and exposes `globalThis.__od`)                         |

## Rules that bite

- For a guest world action, validate its message shape in `src/shared/control-wire.js`.
  Apply its gameplay rules in the simulation when the host processes the action.
  The connection supplies the actor identity. Use a host connection handler
  when a control also needs peer bookkeeping, such as a view change or a ping.
- Terrain changes go through `writeTile`, and the host sends them with
  `drainTileChanges`. Do not resend whole chunks.
- Touch buttons act on `pointerdown`: iOS sends no click while another finger is
  on the screen.
- Canvas UI stays inside `scene.safe` (the safe-area insets).
- Use a distinct `PORT` for e2e, because Playwright reuses a server already on
  its port.
- Use the [game bible](README.md) to find the page that owns a behavior change.
  Keep fixture setup with the fixture and species behavior with the entity.
- Use the `CONTEXT.md` terms. Add a term there when you add a domain idea.

## Commands

```sh
bun run verify                      # fmt, lint, type check, unit tests
PORT=81xx bun run e2e <spec files>  # browser tests on your own port
EVIDENCE=1 PORT=81xx bun run e2e <spec>
bun run evidence:publish <issue>-<slug> <files>
```
