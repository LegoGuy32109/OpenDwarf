# Tutorial dungeon

The default world starts in the tutorial dungeon. Hosts and visitors play in
the same dungeon and share the route into the caves.

The starter room has brass WASD or DRAG on its left side. A single chevron points
toward the east door. The upper bend shows U and O with two empty tiles between
them and ZOOM on the row below. On touch, the same bend shows PINCH above ZOOM.

The sprint room leads straight south into the camera practice room. The sprint
inlay reads SHIFT on keyboard. On touch, it reads SPRINT above TAP and a
double chevron. In the keyboard camera room, H and IJKL introduce free camera
and panning. The top row reads H › I › H, with JKL under I. The second H
recenters the view. On touch, the room shows TWO, FINGER, DOUBLE, and TAP on separate left-aligned rows.

The route turns west into the combat room below the starter room. Every
floor letter takes one tile and shares the stone's lighting and fog.

The combat room has a training dummy centered in a 3×3 practice grid in its
northwest corner. On the right, keyboard players see E and IJKL with SPACE
below. Touch players see DRAG above right-aligned TAP. Players start with an
equipped pickaxe and a stone sword in the bag. Open the inventory with E or
the item button. On keyboard, use IJKL to choose a tool and Space to equip it.
On touch, tap the tool twice in the bag. Combat uses the regular sword rules.

## Stair exit

First-time arrivals start in the WASD room at Z=1. A three-tile-wide staircase
rises to the 9×7 upper room at Z=4. Players climb onto a raised stair tile
when they approach in the direction it points and have clear space above
the approach and landing. The same crossing works downhill in reverse.
Players steer with the usual movement controls. Ascending reduces movement
speed. Descending keeps the regular movement speed. Players can stop, turn,
or change lanes on a tread. Diagonal input can cross the uphill or downhill
edge while steering sideways. A sidewall blocks only the sideways component.
A dwarf finishes crossing one riser before starting the next. Cave creatures
stay on their own floor in the first pass.

The stairwell is in the northwest corner of the combat room. The gate sits
flush with the room's north wall. The upper end enters through a three-tile
opening in the upper room's south wall. [Ulgar](../../entities/ulgar.md) stands
against the north wall. Approach him and choose “I have ore to trade” to open
the [trade panel](inventory-and-shop.md#trade). The east exit leads into the
generated caves.

The dummy's 3×3 practice grid sits in front of the lower stair gate. The white
HIT lettering occupies the three tiles one row north of the dummy. Players can
walk around either side of the dummy to reach the stairs.

The first landed sword hit on the dummy opens the gate, including a hit from
an automatic swing. All three purple blackstone gate bricks break and release
particles in view of the practice grid. The route stays open for everyone for
the rest of the session. The dummy stays available for practice. New arrivals
still start in the tutorial. The upper room has no dummy.

The gate and stair tiles are separate. The gate bricks block the lower
entrance and are protected from mining. The protected solid blocks share a
purple base tint and form a square perimeter. Its sidewalls stop flush with
both landings. Pink protected bricks close the back of the shaft at the upper
level. The lower entrance uses square stone. The upper landing uses the same smooth stone as the checkpoint room. Each raised tread keeps
its stair texture as the dwarf approaches, climbs onto it, and looks down
from above. Higher treads come into view as the dwarf gains elevation.
Players cannot place blocks on the treads or at either mouth.

The camera follows the dwarf up the steps and reveals the upper room as they
crest the landing. The visible tops of the side bricks use the current
view level's tint. Lower treads and descending dwarves in view use the
legacy depth tint. From below, an ascending dwarf fades into fog when
the upper lip hides them.

In the first pass, sword hits, mining, pickups, and thrown items affect only
the actor's current level, even where the stairwell reveals another level.

The checkpoint activates when a dwarf steps off the last stair into the upper
room. No interaction or UI prompt is required. Before reaching it, the dwarf
respawns in the WASD room. After reaching it, the dwarf respawns upstairs for
the rest of the world session, even after returning downstairs. Reconnecting
as the same dwarf preserves the checkpoint. A new world session resets it.
Dwarves keep their inventory and held item between levels. The equipment belt
stays hidden by default. A future craftable belt can make it available.

The tutorial walls and corridors use a one-tile brick lining with occasional
T-joint stone-brick tiles.
Mining through it exposes solid generated natural stone. The lower level has
no natural cave openings. Generated caves are on the upper level.

The stairwell adds an exception to
[single-plane play](../decisions.md#single-plane-play-0011).
The default [stone stair sprite](../../art/tutorial-dungeon/stone-stairs.ase)
uses three visible treads per tile and the +50% stone grain from the comparison.
The four 16×16 tiles face uphill north, east, south, and west, from left to right.
The tread edges have more contrast than the stone grain.
Each tile represents one world Z rise.
The treads retain their natural stone color before depth shading. Three
adjacent stair tiles span the width of the tutorial flight.

## Source assets

The [world recipe](../../src/shared/tutorial-dungeon.js) defines the route.
The texture exporter reads the editable
[masonry tiles](../../art/excalibur/masonry/tiles/), decal masks, palette, and
[stone stairs](../../art/tutorial-dungeon/). To rebuild the textures
after editing the source assets, run:

```sh
bun scripts/export-tutorial-assets.ts
```
