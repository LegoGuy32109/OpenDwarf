# Mining and items

## Mining

With the pickaxe equipped, move toward a wall to mine the tile blocking your
footprint. Turning diagonally preserves progress while that tile still blocks
the attempted step. Releasing movement or steering clear cancels the action.
Holding the action control still mines the facing neighbor. The input adapter renews the action
every four world ticks and cancels it on release or interruption. The host grants a ten-tick lease.
Renewing the same target preserves its start tick and progress. A changed target
stops the previous action even if the new target is refused. Without a renewal,
mining stops at the lease deadline before completing or making another hit
sound. Disconnect and held-item changes also cancel mining.

When mining stops, the tile keeps its cracks and progress. After five seconds
without a miner, the cracks recede by one stage. They recede one more stage
every five seconds until the tile is unmined. Any dwarf can resume from the
remaining progress. Breaking the tile clears its saved progress.

The host checks integer tile coordinates, the play plane, the held pickaxe,
[reach](reach.md), sight, and the material. Movement preserves progress while
the pinned target remains in reach. Closed corners prevent mining. Stone takes 1
s, coal 1.5 s, iron ore 2 s, gold ore, lapis, and redstone 3 s, and diamond and
emerald 4.5 s. The unleased `mine` intent remains available only in explicit
legacy worlds without `planeZ`; playable worlds use `mine-hold`.

`stepMining` cancels invalid actions and completes finished ones. Completion
writes air through `writeTile` and drops one material item on the tile. The host
reveals terrain edits only to peers that see them. A reliable `mining` feed
carries visible cracks and the recipient's own active action, including
elapsed and total time for the breaking stages. Each stage darkens the terrain pixels
under the crack pattern, preserving the tile's base texture and palette.
The tile chooses independent horizontal and vertical flips. The same crack
orientation holds while mining, pausing, and resuming.

The mining crack atlas stores black pixels with varying opacity. Generate it
with `bun scripts/make-item-sheet.ts` so the browser can load the effect
without reading canvas pixels during startup.

While a dwarf digs, the client scatters two small square chips every 120 ms.
The chips come from opposite edges, alternating pairs with each burst. When
the visible tile becomes air, a larger burst starts across the block. Both
effects sample the tile's rock and any ore deposit. Each chip keeps its own
random brightness as it travels outward. The renderer draws mining chips and
sprint pebbles on the same layer above terrain and below drops and dwarves. Use
`/particles off` to clear and turn off both effects in your tab. Use
`/particles on` to turn it back on. The default follows your reduced-motion
preference. A client that did not see the tile being mined can still receive
the opened terrain without playing the effect.

## Items

`src/shared/items.js` holds the item model. An item kind is a string from
`ITEM_KINDS` maps item kinds to the 16×16 frames in `public/assets/items.png`.
`scripts/make-item-sheet.ts` builds the sheet from the Excalibur resource pack's
icons in `art/excalibur/item/`. A stack contains an item kind and a count.
Bags, ground tiles and containers use one stack per kind, capped at 9999.
Players start with a pickaxe and stone sword and hold the pickaxe.

## Manual drops and pickup

X in an open bag drops one selected item on the player's center tile. Like
kinds merge. Each kind on a tile shows for one second. Counts over one show
above the terrain beside the item icon.

The host checks for overlap every tick. The player who manually dropped a kind
can collect it by overlap again after their footprint leaves the pickup area.
Another player can collect it immediately. Normal mining pickup still works
when ore lands under a stationary player. A stack that exceeds the receiving
bag's cap stays on the ground.

Action or Space on the square tile marker takes a single loose stack. For
several kinds, it opens the 3×3 pickup grid. The orange selector follows IJKL,
D-pad, the look stick, and taps. Take collects the whole selected stack.
A plus in the last cell indicates more rows below. The host checks level,
reach, and the identity of the selected stack. For contested takes, the first
valid request receives the stack.

The host sends visible loose drops to each guest. It sends bag contents and
receipts only to their owner. See [inventory and shop](inventory-and-shop.md)
for bag, container and trade controls.

## Throwing coins

`itemInfo(kind).tags` and `hasItemTag(kind, tag)` describe capabilities. Coin
is `throwable`, stone is `placeable`, and pickaxe is `mineable-tool`.
See [placing stone](placing.md) for the placement controls.

The guest sends `{type:"throw",dx,dy}` with a nonzero integer octant. It cannot
supply an origin, item kind, or quantity. `startThrow` validates the player,
plane, origin, equipped capability, and inventory before removing one item.
Refused requests spend nothing. The host uses its player position at release on
Z=1. Flight travels ten tile widths per second and at most four tile widths;
diagonal directions are normalized to the same world distance.

`stepThrows` sweeps each segment through terrain and other players' and NPCs'
half-tile hitboxes. The thrower is excluded. Walls and closed corners stop an
item on the last open tile; an entity stops it on that entity's occupied tile.
There is no damage, bounce, automatic catching in flight, or stone placement.
Once an item lands, the normal pickup rules apply. If a stack already contains 9,999 of the
item, the host retains a stationary flight entry and retries landing after
pickup frees space. This bounded-stack fallback prevents loss or duplication.
The host refuses new throws at 1,024 concurrent entries.

`world.throws` holds current flight entries. Reliable state snapshots carry only
flight visible to their recipient (all flight in master view), with an update
when that filtered list changes. Full state carries current flight during join,
resync, and reconnect; removed or hidden entries disappear from the guest copy.
Input gestures and flight drawing are owned by the input and presentation
features, respectively.
