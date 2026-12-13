# Placing stone

With stone equipped, IJKL shows the grid-snapped square and previews the
block at 50% opacity on an eligible tile. Press Space to place one stone
at that target. A neutral press uses the facing tile.
The square draws over sprites, including the player. It stays visible at
reduced opacity on occupied tiles.
On touch, hold and drag the action control to see the square and preview.
Lift to place one stone. Returning an aimed drag to center cancels placement.
An NPC or pickup interaction can consume the initial press.
Stone uses placement. Coins remain throwable.

## Rules

`placeStone` in `src/shared/placing.js` validates each request on the host
before spending a stone. The client uses the same checks for the preview.

| Reason                    | Case                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `not on the play plane`   | target or player is outside `world.planeZ` in a planar world                                      |
| `no stone held`           | stone is not the held item, or the inventory has none                                             |
| `Something is in the way` | the target is the entity's own tile                                                               |
| `out of reach`            | the target falls outside [reach](reach.md) on the playing plane, lacks an open path, or is unseen |
| `tile is not open`        | the tile is not air                                                                               |
| `Something is in the way` | dropped items lie on the tile or an entity footprint overlaps it                                  |

Players and NPCs both block placement. An entity making a timed move also
blocks its origin and destination tiles.
