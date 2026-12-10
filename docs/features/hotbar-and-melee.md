# Hotbar and melee

The first sword and belt are available in the `simple` preview. The normal
world has an encounter chamber on either side of the east corridor. Browser
harness worlds opt in with `?harness=1&combat=1&encounters=1&layout=room`.

## Agreed controls

- The starter belt has three quick-access slots, arranged left to right beside
  the bag with a visible gap. The tiles use the same shape as Sprint and Chat.
  Desktop labels the tiles 1, 2, and 3. Mobile uses the same order without numbers.
- The stone sword starts in slot 1. The pickaxe starts in hand, so new players
  can still walk into stone to mine. Items can be assigned to slots from the bag.
- A number key or a tap selects a slot immediately. The chosen item takes
  0.5 seconds to come ready by default. Its tile uses a gray version of the
  Sprint fill, rising from bottom to top. Item actions are disabled during
  the switch.
- A ready sword auto-attacks a hostile monster in reach, even while the player
  stands still. It turns toward the nearest eligible monster. A sword swing
  can hit every eligible monster whose body overlaps its arc.
- Holding the action control prepares a manual swing. A directional flick or
  drag selects one of eight directions. Releasing without aiming swings in
  the current facing. An aimed drag that returns to center cancels.
- Monsters take damage and die in the first combat test. Monster attacks and
  player damage can follow after we tune the sword.

## Hotbar rules

| Slot | Starting assignment      |
| ---- | ------------------------ |
| 1    | Stone sword              |
| 2    | Pickaxe, initially ready |
| 3    | Empty                    |

The belt determines capacity. The hotbar stores item references, and the bag
owns the items and their counts. Picking up or spending an item never reorders
the slots. If its stack runs out, the slot retains the assignment and shows
that it is unavailable. Collecting more of that kind makes it available again.
The first version has one stack per kind, so a kind can identify a stack.
Separate item instances can use stable instance IDs when the bag supports them.

The selected slot and ready item are different values during a switch.
Selecting a new occupied slot cancels active mining and clears prepared item
input. The selected tile gains its highlight immediately and starts the gray
fill. Movement, sprint, and automatic pickup continue. The previous tool
stays visible in the held-item display while it is being put away. The new
item appears there after the switch completes. The gray fill marks the only
slot that is currently switching.

The host starts the 10-tick switch when it accepts the request. It checks that
the slot belongs to the current belt and that the bag owns the assignment
both when switching starts and when it completes. Selecting the same pending
slot keeps its original timer. Selecting a different available slot replaces
the pending request and starts its timer. A request for an empty or unavailable
slot leaves the ready item and any pending switch in place. Item actions
pressed during a switch are discarded. Switching causes no replay when an item
comes ready.

Select a stack in the bag, then press a number or
tap a slot to assign it. Keep selection and assignment separate from the
bag's equip action. Assigning to another slot leaves the ready item alone.
Assigning to the active slot or equipping from the bag uses the same switch
timer. The mobile layout must leave the slot targets usable with the bag open.
A hotbar tap must consume its pointer before the large action area can arm a
swing.

## Melee prototype

Use a short forward **arc** against the monsters' half-tile axis-aligned body
boxes. Attack direction comes from an octant. The hit check uses continuous
world coordinates. Monsters can share a tile, and a body straddling the edge
of an arc can be hit.

| Shape            | Where it fits                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Forward arc      | The first sword. Covers a broad sweep and rewards lining up several monsters.                                                       |
| Oriented box     | A narrow thrust or a broad attack with a fixed width. Fast and easy to inspect.                                                     |
| Authored polygon | A later weapon with a deliberate shape that the simpler options cannot express. Curves can be sampled into a polygon ahead of time. |

Start with these tuning values. They are provisional and can change after
playing the prototype.

| Stone sword parameter        | First value                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------- |
| Reach from the player center | 1 tile to the target center, with a 0.95-tile arc                            |
| Total arc width              | 100°                                                                         |
| Wind-up                      | 5 ticks (250 ms)                                                             |
| Active hit                   | 1 tick (50 ms)                                                               |
| Recovery                     | 10 ticks (500 ms) after the streak ends                                      |
| Damage                       | 1 point to each monster hit                                                  |
| Auto-attack                  | Nearest eligible monster in reach, even while stationary                     |
| Hit count                    | One hit per monster per swing. Every eligible monster in the arc can be hit. |

An auto-attack selects the nearest hostile whose body is reachable on the same
level and faces the closest octant toward it. Resolve tied targets in stable
entity-ID order. A wall or closed corner blocks a swing. Other players and
friendly NPCs, including Ulgar, are outside the first prototype's target set.
If a monster moves out before the hit tick, the swing misses it. If another
monster moves into the arc in time, that monster can be hit.

While the action control is held, automatic attack selection pauses. Releasing
starts one manual swing in the selected octant or the current facing when
there was no directional input. Returning to center after aiming cancels the
attack. A manual release during recovery starts no new swing. The attack
direction stays fixed after wind-up begins. Movement remains available, with
the arc anchored to the player's position on the hit tick.

Use test encounters with a 3-health zombie and a 2-health skeleton as
starting values. Show hit feedback on each damaged monster and remove it when
health reaches zero. Stationary monsters and scripted movement remain
available in the test harness.

## Host and multiplayer

The browser host already owns the 20 Hz world tick, terrain, inventory, and
entity movement. Put the swap and attack rules in the shared simulation.
Clients request slot selection and manual attack direction. They never send a
hitbox, target list, damage, or elapsed swap time. The host derives the weapon
and shape from the ready item. Guests can predict a slot highlight or wind-up
for responsiveness, then reconcile to the host tick.

The host needs a short lease on manual preparation so it can pause
auto-attack even when the sword user is a guest. Follow the existing mining
renewal pattern. Release, cancel, item change, or expiry ends the lease.
A valid manual release takes priority over a new auto-swing on that tick.
Both attack modes share the same recovery interval.

Arc math is a small part of the cost. The expensive path is scanning many
monsters for every sword user every tick, testing walls for each candidate,
and repeatedly sending identical combat state. Keep the first version cheap:

1. Scan only for sword-ready actors with no active swing, recovery, or manual
   aim. Start with one scan every two ticks. Use squared distance to the body
   box to reject out-of-range monsters in any direction before checking terrain.
2. Precompute a short convex fan and its bounding box for each of the eight
   directions. Reject distant bodies with the bounding box, then intersect
   the polygon with the remaining bodies on the hit tick. Use the same fan
   to check whether an auto-attack candidate is reachable in its closest
   octant. The test harness can draw the outline over the game.
3. Check walls only after geometry finds a possible target. Start with the
   same fixed-tick world access used by throws. If profiling shows actor scans
   dominate, query entities in nearby grid buckets before testing their boxes.
4. Send the accepted swap or swing start tick and direction. Send hit results
   when they resolve. Reuse inventory and held-item state for the finished
   switch. Guests animate the arc and fill locally from the same weapon data.

Multiple monsters hit by one swing can share one result event. Keep world
collision separate from the attack geometry. The body box can stay half a tile
even when a sprite is recolored or drawn at a different scale.

## Builder checks

- A fresh player sees the sword in slot 1 and can mine immediately with the
  pickaxe. Pressing 1 or tapping its tile starts the same gray fill and timeout.
- While swapping, a player can walk and pick up items. Mining, attacking and
  throwing resume only with the ready item and a valid action.
- Repeated presses on the same pending slot cannot restart or shorten its
  timer. Assigning items never moves an inventory count into a second store.
- A stationary sword user auto-turns toward the closest reachable hostile.
  Two hostile bodies in the arc take one hit each. A friendly body, a monster
  behind a wall, and a monster outside the arc take no hit.
- A manual northward flick swings north on host and guest. Neutral release with
  no aim swings in current facing. Returning to center after aiming and losing
  input focus each cancel an armed action.
- The host removes a defeated monster and replicates the result to guests.
- The three hotbar tiles and bag fit the small portrait safe area. One finger
  can use the hotbar while the other has an established movement control.

## Monster sprites

The editable `zombie.ase` and `skeleton.ase` in `public/assets/` each contain one indexed,
front-facing 16×16 frame. The renderer samples the two frames with nearest
neighbor filtering. The gameplay hitbox stays separate from the sprite size.
Regenerate the sheet as RGB from the project root to preserve each sprite's palette.

```sh
aseprite -b public/assets/zombie.ase --color-mode rgb \
  public/assets/skeleton.ase --color-mode rgb \
  --sheet-type vertical --sheet public/assets/monsters.png
```

## Encounter playtest

Head east from the spawn room. Take the first opening north for the skeleton
and the next opening south for the zombie. Each pursues within its own chamber
and returns home when it loses sight of a target. Vision is 12 tiles (60 ft).
The skeleton walks at 1 tile/s and the zombie at two-thirds of a tile/s.

Both enemies stop to wind up and show an amber tell. The skeleton strikes
after 450 ms and the zombie after 650 ms. A strike checks the chosen player
when it lands and reaches at most 1 tile from center to center. Sword attacks
use the same cap, with the existing arc and body intersection. Testing starts
at 6 HP. Each landed enemy strike costs 1 HP, and a defeat returns the dwarf
to spawn with full health and the same inventory.

## Sword streaks

`public/assets/sword-swing-cardinal.ase` and
`public/assets/sword-swing-diagonal.ase` each store eight white frames in a
16×16 tile. The cardinal source faces east and the diagonal source faces
northeast. The renderer rotates and offsets them around the dwarf for all
eight octants. The renderer scales each streak and its offset to 90% around
the dwarf’s center. The default tint is `#6d1c1c` from the playground.

The right-handed wipe travels counterclockwise. Add `?swing=left` to play the
left-handed wipe in reverse. Handedness changes the visual on that client.
The host still resolves hits from the weapon's attack arc. Each frame lasts
50 ms and the hit lands halfway through the 400 ms streak. Once the streak
ends, a faint gray overlay drains from the top of the dwarf sprite over
half a second. Action inputs are blocked through the swing and recovery.
Movement, sprint, and automatic pickup remain available.

```sh
aseprite -b public/assets/sword-swing-cardinal.ase public/assets/sword-swing-diagonal.ase \
  --sheet-width 128 --sheet-height 32 --sheet public/assets/sword-swings.png
```
