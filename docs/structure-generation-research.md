# Building and spawning ruins in Open Dwarf

Design proposal, December 15, 2026.

Build the first ruins in the game with a small masonry kit. Capture their walls, floors, and openings as reusable stamps. Once the captured sites are fun to explore, use a seeded placement pass to find cave entrances for them. The first prototype can copy and paste within a running host session. A hand-curated JavaScript recipe can carry a favorite build into a later session.

## Starter kit from the local pack

The local Excalibur V1.21.10 resource pack contains these textures under `assets/minecraft/textures/block/`. The starter kit uses five textures.

| Building use            | Pack file                   | What it contributes                                                                   |
| ----------------------- | --------------------------- | ------------------------------------------------------------------------------------- |
| Walls                   | `stone_bricks.png`          | Large masonry joints that stand out against natural cave stone.                       |
| Damaged walls           | `cracked_stone_bricks.png`  | The same masonry proportions with a visible fracture.                                 |
| Floor                   | `smooth_stone.png`          | Broad paving with a recessed edge. Already checked into Open Dwarf and used at spawn. |
| Threshold or pillar cap | `chiseled_stone_bricks.png` | A concentric square that reads from above. Use it sparingly at transitions.           |
| Rubble                  | `cobblestone.png`           | Rounded, uneven stones that break up the regular brickwork around a breach.           |

The pack also has `deepslate_tiles_top.png` and `cracked_deepslate_tiles_top.png` for a tighter floor pattern. Save them for a second building style. The mossy textures have distinct green pixels. If they enter the kit, give the vegetation its own mask or palette slot so a stone recolor can preserve the moss. The pack's published terms restrict adaptations, and Maffhew lists permission as the way to waive those terms. Original indexed masonry or permission from the author are options for releasing a tinted kit. [Excalibur terms](https://www.curseforge.com/minecraft/texture-packs/excalibur#description)

## Texture and color

`make-terrain-shades.ts` derives shade indices for four natural textures and the spawn room's smooth-stone paving. The client recolors all five frames with the shared Deep Joints ramp. Spawn paving still uses a fixed rectangle. A portable floor needs its own tile-level style selection. [Shade generation](../scripts/make-terrain-shades.ts) · [Palette uploader](../src/client/render.js) · [Surface lookup](../src/shared/surface.js)

- **Texture supplies the shape.** Store shade indices for brick joints, edges, cracks, and highlights. Preview the first masonry frames against the stone ramp. Tune their ranks by eye if automatic brightness mapping weakens a crack or a mortar seam.
- **The palette supplies color.** Preview warm limestone, cold slate, and muted red masonry with the same index data. The first palette control can recolor the whole kit with the existing upload approach. If two ruins need different palettes in view at once, assign a palette per stamp and build a small atlas row for each active palette. Both versions can use the same source images and palette data.
- **Tile style supplies placement.** Track masonry appearance independently of collision and mining rules. A brick wall can behave like stone. Paving can be a style on the permanent support floor. Mining a wall clears its wall style and reveals the floor beneath. The renderer applies floor darkening, lighting, and fog after color selection.

## Build, copy, stamp

Start with a host-only brush in a small test cave. Offer wall, cracked wall, floor, threshold, rubble, and carve. Use the brush to build a broken gate, a bend in a passage, and a room with a recognizable purpose. Walk the site at normal zoom before turning it into a template.

1. **Select with two corners.** Show the rectangle in the world. Mark an entrance tile and facing when the stamp will be used for cave placement.
2. **Capture relative to the selection.** Keep wall geometry, wall style, and paving aligned. Distinguish explicit openings, which carve destination rock, from cells that preserve destination terrain. A rectangle can contain both a hand-carved room and adjacent cave floor.
3. **Preview and stamp.** Show the ghost footprint and entrance before applying a placement. Start with translation and a quarter-turn if needed. Rotate the entrance with the footprint. Check that the entire destination is available before a paste. Preview walls that would replace existing walkable cells.
4. **Keep the first clipboard in host memory.** To carry a favorite build into later sessions, promote that stamp into a small JavaScript recipe using the builder’s local coordinates and paint order. This can start as a developer clipboard snippet that the author pastes into the repo. A deliberately saved template is the only artifact needed across sessions. [World builder](features/world-building.md#builder-api)

One decision to test early is which cells a capture should include. In a clean build area, include the whole floor plan. In a live cave, capture deliberate brush edits and allow the author to add openings or preserve natural cells before stamping. Capturing all air in a rectangle could carve a square halo around every site.

## Spawn authored places

Try three silhouettes with the same kit. A **breached gatehouse** straddles a cave passage and frames a route players already use. A **quarry workshop** attaches a paved room and a rubble pocket to the side of a cave. A **fallen watch post** occupies a short dead end with a distinct threshold and a break miners can widen. Their footprints and relationship to the cave provide variety even with one palette.

Start with fixed placements in a playtest recipe. When the templates feel distinct, pick candidates from seeded regions larger than a stamp. For each candidate, find a reachable local approach in the immutable cave field. A mostly solid footprint works well for a side room. A gatehouse needs an existing passage through it. Reject a version that seals a cave route or buries its entrance. Keep the spawn corridor clear. Minecraft’s ruin data is a precedent for controlling placement independently of which variant is selected. [Minecraft ruined portal placement](https://raw.githubusercontent.com/misode/mcmeta/data/data/minecraft/worldgen/structure_set/ruined_portals.json)

Use the same stamp for manual preview and generated terrain. Each intersecting 16×16 chunk applies its portion of the same seeded plan, regardless of generation order. The host reapplies mining and placing edits after regeneration. Keep floor and wall styles attached to the relevant tiles so mining can expose paving and the guest can see the same result. Before expanding the catalog, verify one cross-chunk stamp, one intentional opening, one preserved natural cell, and one mined wall after a chunk unload and reload. [Terrain generation](../src/shared/generation.js) · [Chunk regeneration](../src/shared/terrain.js)

Whole-site stamps are enough to learn whether the sites are worth finding. If repeat visits become predictable, use a small room graph and join captured rooms by compatible entrances. Establish a route before fitting the rooms, then verify on the actual tiles that the entrance, side rooms, and any return path are walkable. [Mission and space research](https://sander.landofsand.com/publications/Dormans_Bakkes_-_Generating_Missions_and_Spaces_for_Adaptable_Play_Experiences.pdf) · [Spelunky room template demo](https://tinysubversions.com/spelunkyGen2/)

## Ore sprite prototype reviewed

This review covers the local ore atlas rework that was present during research.

| Input          | Current options                                                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deposit shapes | Eight 16×16 patterns in indexed Aseprite files. Five nugget layouts, `vien` (the filename), `gem`, and `crystal`.                                                           |
| Palettes       | Coal, diamond, gold, iron, emerald, copper, lapis, and redstone. The seven playable ore materials use their own palettes. Copper appears in art previews.                   |
| Orientation    | Original, H, V, and HV. The lower half of each pattern supplies a vertically reflected mask with adjusted shading. H and HV mirror their source horizontally.               |
| Rock           | Stone, andesite, diorite, and granite. The deposit is transparent over the rock selected for that tile.                                                                     |
| Selection      | Generated veins choose one of all eight patterns per vein and a flip per occupied tile. Authored tiles pick the named default for their ore and use coordinate-based flips. |

The combination sheet shows 1,024 previews. The overlays sheet shows the masks and palettes independently. Aseprite index 0 is transparent. The generator maps the other indices by relative shade rank into the selected RGB palette. The game reads a 512×128 deposit atlas, with 32 columns and eight palette rows. [Ore atlas guide](features/world-and-terrain.md#ore-atlas-for-art-and-palette-experiments) · [Atlas script](../scripts/make-ore-atlas.ts) · [Pattern and palette order](../src/shared/materials.js)

The authoring options are files and ordered lists. Edit a mask or palette and rebuild with `bun scripts/make-ore-atlas.ts`. The command rebuilt both Aseprite sheets and both PNGs byte-for-byte in a temporary copy. The targeted materials, generation, spawn-room, and unloading suites passed all 43 tests. Browser play and visual readability at game zoom still need a check when adding structure art.
