# Sight and view modes

`/entity` uses a 20-tile field of view on Z=1 in playable worlds.
Supporting-floor visibility follows the playable cell. Unused levels do not cast
rays or reveal caves through the floor. Explicit legacy 3D fixtures retain the
three-axis sight rule. Terrain leaving view is remembered with a soft
yellow-white parchment tint. Unexplored space shows a dark 16×16 Smoked
Paper sprite that repeats once per world tile. A dark-purple edge fades into
known walls and floors wherever they border unexplored space. The edge uses
the wall shadow atlas with a tint sampled from Smoked Paper. The remembered multiplier
`[1, 0.95, 0.78, 1]` applies after surface shading, preserving the floor’s 0.62
brightness relative to walls. The tile stays opaque. The warm tint is lighter
and less saturated than the former yellow, and it preserves floor shading.
Remote entities fade by their center's distance to the closest visible edge, and
the fade persists when they stop. A sight change blends over 150 ms; the guest
can briefly retain the last visible sprite position while it fades out. Entity
view contains currently visible players and NPCs plus last observed terrain;
undiscovered terrain is unknown.

`/master` shows the full world and permits camera panning at every zoom. The
camera keeps at least one loaded chunk column and row on screen but may pass the
loaded terrain by up to half a viewport on each side (`clampCameraAxis`);
terrain that is not loaded draws as stone. Panning moves the same screen
distance per second at every zoom (`masterPanStep` divides by the zoom). Any
player can use `/master` for an unrestricted camera and the complete world view,
then `/entity` to return to the player's field of view. `/master` requests a
full snapshot from the host. Returning to `/entity` drops master-only data and
adds only tiles in the player's current sight to entity memory. Master travel
does not add tiles to entity-view memory, so it does not reveal the path there.
These commands grant no movement or world-editing powers.

The browser host computes each joining player's sight and sends only currently
visible entities and discovered terrain in `/entity`. The host sends only
entities whose center tile is visible. The host and guests keep the last
observed floor and walls in explored areas even after the live chunk unloads.
The host browser still owns the full world, so
this is a view protocol, not a security boundary. Guest packet filtering is not
an anti-cheat boundary.

Same-level rays check every grid cell touched at a corner, so the ray works
the same in both directions. On the playing plane, an immediately diagonal
tile and its floor are visible if either cardinal tile on the way is open.
This lets a dwarf keep seeing that diagonal after mining a wall there. The
extra tile cannot reveal tiles farther around the corner. Different-height
sight retains the legacy ray rule in
[visibility](../../src/shared/visibility.js).

The host sends a view filtered for each joining tab every 500 ms, and when that
player's sight moves to another tile. Visibility uses one bit mask per chunk in
network snapshots. Terrain does not repeat: the host sends only the tiles that
entered the player's remembered terrain or changed in it since the last packet,
as run-length encoded 16×16 chunks in `reveal`, and the guest keeps its own copy
(see [networking](networking.md)). A tile is remembered when that copy knows it
and the visible mask does not hold it, so remembered terrain keeps its subtle
tint without a memory mask on the wire. The host keeps remembered terrain and
view mode in the browser; closing that world discards them. They survive a
guest's rejoin, which sends the whole remembered terrain again in batches.
