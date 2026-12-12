# Hotbar and melee

The sword and belt are available on the `simple` preview. The east corridor
in normal play leads into natural caves. The authored combat chambers are
available through `?harness=1&combat=1&encounters=1&layout=room` for repeatable
tests.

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
- A ready sword auto-attacks a hostile monster or the training dummy in reach,
  even while the player stands still. It turns toward the nearest eligible
  target. A sword swing can hit every eligible target whose body overlaps its arc.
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

Use a short forward **arc** against axis-aligned damage boxes. Each edge
extends two 16×16 sprite pixels past the movement box, giving the standard
entity a 12×12 damage box and an 8×8 movement box. Attack direction comes from
an octant. The hit check uses continuous world coordinates. Any contact
between the arc and an eligible damage box counts if the path is clear.

| Shape            | Where it fits                                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Forward arc      | The first sword. Covers a broad sweep and rewards lining up several monsters.                                                       |
| Oriented box     | A narrow thrust or a broad attack with a fixed width. Fast and easy to inspect.                                                     |
| Authored polygon | A later weapon with a deliberate shape that the simpler options cannot express. Curves can be sampled into a polygon ahead of time. |

Start with these tuning values. They are provisional and can change after
playing the prototype.

| Stone sword parameter        | First value                                              |
| ---------------------------- | -------------------------------------------------------- |
| Reach from the player center | 0.95-tile arc                                            |
| Total arc width              | 100°                                                     |
| Wind-up                      | 5 ticks (250 ms)                                         |
| Active hit                   | 1 tick (50 ms)                                           |
| Recovery                     | 10 ticks (500 ms) after the streak ends                  |
| Damage                       | 1 point to each eligible target hit                      |
| Auto-attack                  | Nearest eligible monster in reach, even while stationary |
| Hit count                    | One hit per eligible target per swing.                   |

An auto-attack selects the nearest hostile whose body is reachable on the same
level and faces the closest octant toward it. Resolve tied targets in stable
entity-ID order. A wall or closed corner blocks a swing. Automatic attacks target monsters. Manual swings can also hit other dwarves.
Friendly NPCs, including Ulgar, take no damage.
If a monster moves out before the hit tick, the swing misses it. If another
monster moves into the arc in time, that monster can be hit.

With a sword equipped, IJKL shows an empty progress circle and pauses new
auto-attacks while a direction is held. Holding the action control or aiming
with a touch drag also keeps auto-attacks paused and starts filling the
circle's nine frames in about 550 ms. The circle stays
at half opacity throughout. It flashes amber for 200 ms on reaching full,
then stays white. Releasing while amber adds one damage and colors the swing
streak amber. Earlier and later releases deal the standard damage.
Each landed hit shakes the attacker's camera for 140 ms, with a peak of
5 CSS pixels for a normal hit and 10 for an amber crit. An amber hit also
pushes each target up
to half a tile away, stopping at walls, bodies, or unsupported tiles. A lethal
hit starts the death fade at the landing spot. A surviving target's movement
pauses for 750 ms. The same dark overlay used for swing recovery drains
top to bottom over the stun, shading only the sprite silhouette.
The host measures the time between
the initial preparation and release. Aim stays on the last selected octant
through neutral input, and a manual release during recovery starts no new
swing. Movement remains available, with the arc anchored to the player's
position on the hit tick.
While a direction is held, the aim circle stays above sprites after release.
The recovery or stun overlay drains down the circle along with the sprite.

Press F2 to replace the progress circle with the aiming arc and show cyan
movement boxes, purple damage boxes, and wind-up arcs.
On the hit tick, a red 4×4 sprite-pixel outline marks the arc's tip. A damage
box brightens when the entity takes a hit.

Use test encounters with a 3-health zombie and a 2-health skeleton as
starting values. Defeated entities stay at the hit position and keep their
red hit tint as the whole sprite fades out over 600 ms. Monsters return home 1.5 seconds after defeat once the spawn
position is clear. Stationary monsters and scripted movement remain
available in the test harness.

## Host and multiplayer

The browser host already owns the 20 Hz world tick, terrain, inventory, and
entity movement. Put the swap and attack rules in the shared simulation.
Clients request slot selection and manual attack direction. They never send a
hitbox, target list, damage, or elapsed swap time. The host derives the weapon
and shape from the ready item. Guests can predict a slot highlight or wind-up
for responsiveness, then reconcile to the host tick.

The host uses short leases for directional preview and manual preparation,
including for guests. Preview pauses auto-attacks and leaves the charge timer
idle. Release, cancel, item change, or expiry ends the corresponding lease.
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
   switch. The swing feed includes the host's current tick so each guest can
   translate start ticks to its local clock. An ongoing swing keeps that
   translated start when other swings enter or leave the feed. Guests animate
   the arc and fill locally from the same weapon data.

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

## Spawn-room training dummy

The dummy stands one tile in from the west and south walls, so players can
walk around all four sides. It uses the normal melee reach, hit flash, and
amber crit stun overlay. The dummy stays in place and survives every hit.

## Entity sprites

The vertical atlas holds one 16×16 frame per entity in this order: zombie,
skeleton, spider, bat, training dummy. The editable sources live in
`public/assets/`. The renderer uses nearest-neighbor filtering. The gameplay
hitbox stays separate from the sprite size.
The bat and dummy frames were appended to the shipped atlas. A full rebuild
uses the latest editable artwork for every frame, including unpublished edits
in the spider source. Run it in RGB mode to preserve each sprite's palette.

```sh
aseprite -b public/assets/zombie.ase --color-mode rgb \
  public/assets/skeleton.ase --color-mode rgb \
  public/assets/spider.ase --color-mode rgb \
  public/assets/bat.ase --color-mode rgb \
  public/assets/dummy.ase --color-mode rgb \
  --sheet-type vertical --sheet public/assets/monsters.png
```

## Cave-roaming playtest

Head east from the spawn room and follow the tunnel into the natural cave.
The host attempts to place one pack of up to two mobs in loaded cave floor.
Packs cannot spawn in view, within eight tiles of a player, or within the
16-tile safe approach around spawn. Candidates must be reachable by a short
route from a player. A pack starts with a skeleton or zombie and may include
one spider. After a pack clears or retires, the host waits 30 seconds before
trying again.

Mobs pursue visible players and investigate a last seen position for up to
two seconds. They steer directly where their bodies fit and search a bounded
route through loaded tiles around walls. Dwarves and camera views drive chunk
loading and retention for this playtest. Add `?harness=1&combat=1&cave-mobs=1&layout=room`
to exercise this mode with the browser harness.

### Bats

Bats spawn alone, on a separate timer from hostile packs. The host keeps up to
one bat at a time. A resting bat stays still. A spooked bat flies at twice
the dwarf's sprint speed (20 ft/s). Its reserve lasts 18 seconds of sprinting
and takes six seconds to refill from empty. If an exhausted bat hears
another noise before it refills, it takes off at one sixth of the dwarf's
walking speed (about 0.83 ft/s).

| Noise           | Hearing range along open passages | Time spooked |
| --------------- | --------------------------------- | ------------ |
| Walking steps   | 4 tiles                           | 6 seconds    |
| Sprinting steps | 8 tiles                           | 8 seconds    |
| Hostile groans  | 10 tiles                          | 9 seconds    |
| Breaking rock   | 12 tiles                          | 10 seconds   |

A bat aims for a spot 24 tiles by open passage from the source, regardless
of the sound type. When a wall or body blocks it, or when it hears another
sound in flight, it picks a new open direction from eight directions. It
prefers to turn instead of reversing when there is room, and favors headings
that increase its distance from the noise. It can change course from new
sounds at most twice per second. It settles when it reaches its destination,
the timer ends, or it exhausts its stamina. Another audible noise can start
a new flight.

The bat chirps on takeoff and occasionally in flight. Short wing flaps play
in flight. An exhausted bat makes floor footsteps when walking. A perched
bat stays silent. Bat cues are positional
and do not trigger fleeing. The host reads world sound events even when
client effects are muted. Bats never attack. They currently have one HP,
take hits from manual swings, and use separate hurt and death cues.

## Authored encounter fixtures

Head east from the spawn room. Take the first opening north for the skeleton
and the next opening south for the zombie. Each pursues within its own chamber
and returns home when it loses sight of a target. Vision is 12 tiles (60 ft).
The skeleton walks at 4 ft/s (0.8 tiles/s) and the zombie at 3⅓ ft/s
(two-thirds of a tile per second).

Both enemies keep moving at their walk speed through swings and recovery.
Their punch uses a 0.65-tile arc radius compared with the dwarf sword's
0.95-tile radius. Auto-attacks use that shorter arc for both acquisition and
impact, with the same damage-box overlap and wall rules. The punch uses
the same streak frames scaled toward the attacker by the reach ratio.
The swing keeps its starting octant and follows the attacker.
The host moves dwarves and enemies before checking contact halfway through
the 400 ms streak. A swing has 500 ms of recovery. A target can be hit when
the arc overlaps the edge of its damage box, even if its center is more than
5 ft away. Manual swings can hit another dwarf inside the arc. Simultaneous
strikes resolve together. Dwarves start with
6 HP and return to spawn at full health with their inventory after the fade.

## Spider arena fixture

In the authored encounter fixture, follow the east corridor past the skeleton and zombie chambers.
The third opening, south at x=36, leads into the spider arena. The spider has
3 HP, deals 1 damage on contact, and respawns in the arena when its home is
clear. It walks at 4 ft/s and pursues by sprinting at 8 ft/s while it has
stamina.

Spiders use short footstep samples. They call on spotting a player and
occasionally while idle, play distinct cues at the start of a charge and
the release of a lunge, and play a death cue when defeated.

The spider stops to charge. The dark overlay switches on at a fixed opacity
and stays there until it releases or cancels. Guests receive only the crouch
flag. Charge progress and aim are private. Releasing below half charge
(350 ms) commits to a short bite with the same reach, damage, wind-up, and
recovery as a zombie punch. It can miss if the target steps out of reach.
At half charge the spider lunges two tiles, rising to three tiles at full
charge (700 ms). The first blocking body or wall stops the lunge, which
always has 500 ms of recovery. A hostile player takes damage once.
Brief charges are favored at close range, and longer charges occur in
lunge range when sprint is low.

## Sword streaks

`public/assets/sword-swing-cardinal.ase` and
`public/assets/sword-swing-diagonal.ase` each store eight white frames in a
16×16 tile. The cardinal source faces east and the diagonal source faces
northeast. The renderer rotates and offsets them around each entity for all
eight octants. The renderer scales each streak and its offset to 90% around
the sprite center. The default tint is `#6d1c1c` from the playground.

The right-handed wipe travels counterclockwise. Add `?swing=left` to play the
left-handed wipe in reverse. Handedness changes the visual on that client.
The host still resolves hits from the weapon's attack arc. Each frame lasts
50 ms and the hit lands halfway through the 400 ms streak. A dark gray
overlay shades the sprite silhouette from the moment the attack starts. Once the streak
ends, the overlay drains top to bottom over half a second. Action inputs are
blocked through the swing and recovery.
Movement, sprint, and automatic pickup remain available.

```sh
aseprite -b public/assets/sword-swing-cardinal.ase public/assets/sword-swing-diagonal.ase \
  --sheet-width 128 --sheet-height 32 --sheet public/assets/sword-swings.png
```
