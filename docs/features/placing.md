# Placing stone

Hold the action control with stone equipped to see a grid-snapped square.
An eligible tile previews the placed stone at 50% opacity. Aim with a touch
drag, IJKL, or the right stick. Release to place one stone, or return an
already-aimed gesture to neutral to cancel. A tap uses the facing tile.
An NPC or pickup interaction can consume the initial press.
Stone uses placement. Coins remain throwable.

## Rules

`placeStone` in `src/shared/placing.js` validates each request on the host
before spending a stone. The client uses the same checks for the preview.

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
