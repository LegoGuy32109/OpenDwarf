# Movement

Players and the corner NPC use continuous x/y centers and half-tile square
footprints. They stop between tiles, slide along flat walls, and block one
another when footprints overlap. In the default world, player movement stays
on the current level until it crosses an oriented stair edge. Ascending at the
edge uses 70% of the regular speed. Descending keeps the regular speed. A
dwarf reserves both ends until the crossing finishes. See the
[tutorial stairwell](tutorial-dungeon.md#stair-exit).

Planar test recipes set `world.planeZ=1` and keep all movement on that plane.
Ordinary walls and floor edges never change the player's level. The host and
local prediction call the same shared movement rules.

Explicit low-level fixtures without `planeZ` retain one-level climbs and
descents, with reserved origin and landing footprints and elevation
interpolation. See [ADR 0002](../decisions.md#continuous-movement-0002).

On a keyboard, WASD moves the player continuously in eight directions. Keyboard
diagonals and the left stick share the same full walking speed, 30 ft or 1 tile
per second; release a direction to stop between tile centers. Hold Left Shift
or the touch sprint button to double walking speed. Double-tap the same
control to lock or unlock sprint. ZL still toggles this lock on a gamepad.
The reserve drains only while sprinting and making progress. It replenishes
while walking or standing still, including while sprint is locked.

The rotating stamina square appears above and to the left of the local dwarf.
Its animation follows the remaining reserve. It drains in dark green, fills in
orange during normal recovery, and fills in red after exhaustion locks sprint.
The square draws at 25% opacity above entity sprites.
The square disappears when stamina is full. The sprint button is above the
equipped item. Its arrows turn green when sprint is on, and a padlock shows
when sprint is locked on. Exhaustion clears the padlock and dims the arrows
until stamina is full.

Grounded entities kick up small pebbles from the floor while sprinting.
The pebbles arc backward from their feet. They share the mining particle
layer and its `/particles on` and `/particles off` control.

Movement begins locally on the next 50 ms simulation tick. The browser host
applies each joining player's eight-direction input on its 20 Hz simulation
tick, and the joining browser predicts its own movement immediately. See
[networking](networking.md) for how movement travels.

The corner NPC follows an E, S, W, N loop around four tiles and pauses one
second after every two loops. It uses the same move rules as players.

Facing starts south (`{x:0,y:1}`) and follows nonzero intended movement as an
eight-direction octant. Blocked movement still turns the entity. Neutral input
preserves facing. Horizontal input continues to update `facingLeft` for sprite
flipping. A malformed off-plane entity cannot move until its state is corrected.

In the default world and planar test worlds, targeting defaults to the adjacent tile in retained facing.
An explicit aim can override that direction. Targets and reach stay on the player's current level. The existing diagonal reach rule
still requires at least one open side, so actions cannot pass through a closed
corner. Legacy fixtures without `planeZ` retain their previous 3D target rules.
