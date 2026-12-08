# Placing stone

Stone placement is disabled in play. Stone still works as a throwable item.
A tap with stone equipped can pick up dropped items or interact with an NPC.
The host refuses a `place` packet with `stone placement disabled`, without
spending an item or writing terrain.

The checks below describe the retained `placeStone` helper for future work.

## Rules

`placeStone` in `src/shared/placing.js` is the one check. The helper rejects, in this order:

| Reason                    | Case                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| `not on the play plane`   | target or player is outside `world.planeZ` in a planar world                                   |
| `no stone held`           | stone is not the held item, or the inventory has none                                          |
| `Something is in the way` | the target is the entity's own tile                                                            |
| `out of reach`            | the tile is not in [reach](reach.md): the 3×3×3 around the entity, by an open path, seen       |
| `tile is not open`        | the tile is not air                                                                            |
| `Something is in the way` | dropped items lie on it, an entity footprint overlaps it, or an NPC such as Ulgar stands on it |

An entity footprint covers a player, an NPC (the shopkeeper Ulgar included), and
the player's own body. A walking entity also blocks the tile it leaves and the
tile it walks into.
