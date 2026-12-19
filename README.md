# Open Dwarf

Open Dwarf is a browser-hosted multiplayer adventure. Players explore, change
terrain and speak to nearby dwarves in real time. The long-term direction is a
tabletop-style adventure led by the host or a player they appoint. See the
[adventure direction](docs/adventure-direction.md) and the
[game bible](docs/README.md).

## Run

```sh
bun install
bun run dev      # local shell serving the working tree at http://localhost:8000/
bun run start    # start the shell with normal build routing
bun run verify   # format, lint, types, unit tests (the pre-push hook)
bun run e2e      # full Playwright browser suite
bun run hooks    # install the pre-push hook
```

Local development downloads missing sound effects on startup. See
[media](docs/features/media.md#local-development) and
[testing and evidence](docs/features/testing-and-evidence.md).

## Builds, previews, and main

A pushed branch is a preview at `https://od.joshhale.me/b/<branch>`. Production
`/` serves main, which changes only with `bun run od promote ... --prod`. Only
shell code needs `bun run deploy`. See
[shell and builds](docs/features/shell-and-builds.md).

## Controls

| Action                     | Keyboard                 | Touch                 |
| -------------------------- | ------------------------ | --------------------- |
| Move and retain facing     | WASD                     | left stick            |
| Sprint                     | Left Shift               | button above bag      |
| Aim an armed coin or stone | IJKL while holding Space | drag action button    |
| Zoom                       | U/O, mouse wheel         | pinch                 |
| Mine                       | hold Space with pickaxe  | hold action button    |
| Place or throw             | release Space            | release action button |
| Inventory                  | E                        | bag at bottom right   |
| Chat, command              | T, `/`                   | chat at bottom left   |
| Menu                       | Escape, Q                | ESC at top center     |

Gamepad buttons and the rest are in
[controls and UI](docs/features/controls-and-ui.md).

## Documentation

Use the [game bible](docs/README.md) to look up an entity, mechanic, or UI
element. The feature index below also covers development and operations.

### World and actions

- [Tutorial dungeon](docs/features/tutorial-dungeon.md)
- [World and terrain](docs/features/world-and-terrain.md)
- [World building](docs/features/world-building.md)
- [Movement](docs/features/movement.md)
- [Sight and view modes](docs/features/sight.md)
- [Reach and targeting](docs/features/reach.md)
- [Mining and items](docs/features/mining-and-items.md)
- [Placing](docs/features/placing.md)
- [Inventory and shop](docs/features/inventory-and-shop.md)
- [Hotbar and melee](docs/features/hotbar-and-melee.md)

### Social play and audio

- [Chat](docs/features/chat.md)
- [Chatter](docs/features/chatter.md)
- [NPC conversations](docs/features/npc-conversations.md)
- [Sound events](docs/features/sound-events.md)
- [Sound effects](docs/features/sound-effects.md)
- [Music](docs/features/music.md)

### Client presentation and assets

- [Controls and UI](docs/features/controls-and-ui.md)
- [Portrait presentation](docs/features/portrait-presentation.md)
- [Cursor](docs/features/cursor.md)
- [Arrow masks and palettes](docs/features/arrow-palettes.md)
- [Aseprite and SPA tooling](docs/features/aseprite-and-spa.md)
- [Media](docs/features/media.md)
- [Offline play](docs/features/offline.md)
- [Startup terminal](docs/features/startup-terminal.md)

### Hosting and delivery

- [Networking](docs/features/networking.md)
- [Sessions and signaling](docs/features/sessions-and-signaling.md)
- [Shell and builds](docs/features/shell-and-builds.md)
- [Admin dashboard](docs/features/admin-dashboard.md)

### Engineering and evidence

- [Architecture rules](docs/features/architecture-rules.md)
- [Code quality](docs/features/code-quality.md)
- [Combat fixtures](docs/features/combat-fixtures.md)
- [Testing and evidence](docs/features/testing-and-evidence.md)
- [Render performance](docs/features/render-performance.md)
- [Frame stats and lag-spike logging](docs/features/frame-stats.md)

<!-- Add a line here for each new docs/features/*.md file. -->

For cross-feature tradeoffs see [design constraints](docs/decisions.md). For
measured workloads and results see [stress runs](docs/stress-runs/README.md).

## Credits

The stone floor, the ore tiles (`public/assets/floor.png`, `ores.png`), the
terrain variants (`public/assets/terrain.png`), the item icons (`items.png`,
from `art/excalibur/item/`), and the breaking cracks (`cracks.png`, from
`art/excalibur/block/`) come from
[Excalibur](https://www.curseforge.com/minecraft/texture-packs/excalibur) by
Maffhew, licensed
[CC BY-NC-ND 3.0](http://creativecommons.org/licenses/by-nc-nd/3.0/us/). The
floor's stone frames are lightly edited. Sound effect samples come from
Minecraft mods and resource packs; each sample's `note` in
`media/index/sfx.v1.json` names its source.
