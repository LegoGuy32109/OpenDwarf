# Hotbar and melee

A dwarf can keep tools in quick reach and change what is ready while moving.
The sword can defend an idle dwarf automatically, or the player can choose the
direction and timing of a manual blow.

## Controls

- The three belt slots sit beside the bag. Press a number key or tap a tile to
  select it. Select a stack in the bag and press a number or tap a tile to
  assign it.
- Hold the action control with the pickaxe ready to [mine](mining-and-items.md).
  With a sword ready, the dwarf turns and swings at a reachable hostile or the
  training dummy, even while standing still.
- Hold the action control to prepare a manual swing. Aim in one of eight
  directions or release without aiming to swing in the current facing.
  Dragging back to center after aiming cancels the action.

## Hotbar rules

| Slot | Starting assignment      |
| ---- | ------------------------ |
| 1    | Stone sword              |
| 2    | Pickaxe, initially ready |
| 3    | Empty                    |

The bag owns item counts. A belt slot remembers its assigned kind even when
its last item is spent. Collecting another makes that slot usable again.

Selecting an available tool highlights its tile and fills it gray for half
a second. The new tool becomes usable when the fill completes. Switching
cancels mining and prepared actions. Walking, sprinting and pickup continue.
Actions pressed during the switch expire. Selecting the same pending tool
keeps its timer. Selecting another available tool starts a new switch.
Selecting an empty or depleted slot leaves the current selection alone.

Assigning another slot leaves the ready tool in hand. Reassigning the active
slot or equipping from the bag uses the same switch delay.

## Melee

The stone sword sweeps a forward arc in one of eight directions. A swing
can strike several bodies once each. A body can take a glancing hit when the
edge of its damage box overlaps the arc and the path is clear. The attack
keeps its starting direction as the attacker moves.

The sword has a broader reach than an enemy punch and normally deals one
damage. Hostile punches use the same contact and wall rules. The attacker's
and target's positions at impact decide the result.

Auto-attacks turn toward the nearest reachable hostile. A wall or closed
corner blocks the strike. Manual swings can also hit other dwarves and
[bats](../../entities/bat.md). The [dummy](../../entities/training-dummy.md)
accepts practice hits, and [Ulgar](../../entities/ulgar.md) is safe from swings.

Directional aim pauses automatic attacks. Loose items and containers leave
sword aim available. Use a pickaxe or an empty hand to inspect them. Holding the action control fills
a charge circle. Releasing during its brief amber flash adds one damage and
knocks the target back up to half a tile. Walls and bodies can stop the push.
Survivors are briefly stunned. A lethal critical hit leaves the defeated
target at its landing spot. A landed hit shakes the attacker's camera and an
amber hit gives a stronger shake. A manual release during recovery expires.

Press F2 to replace the progress circle with the aiming arc and show cyan
movement boxes, purple damage boxes, and wind-up arcs.
On the hit tick, a red 4×4 sprite-pixel outline marks the arc's tip. A damage
box brightens when the entity takes a hit.

Defeated monsters keep their hit tint as they fade. A player drops their bag
into a sideways corpse at the final death tile. The player respawns with full
health, one pickaxe, and one stone sword. See
[death, loot, and spawn](inventory-and-shop.md#death-loot-and-spawn).
The same swing can hit several targets, and simultaneous strikes resolve
together.

Damage shows a health bar below the affected player's dwarf. The red
fill snaps to the remaining health over a dark red track. A pale pink trail
drains from the pre-hit fill by one sprite frame every 100 ms. At 5/6 HP,
the bar stays at full opacity for five seconds from the hit. Each additional
missing HP multiplies that duration by 1.5. When the timer expires, the bar
fades over 300 ms. Below one-third health, it stays visible at 25% opacity
until the dwarf heals to at least one-third health. A new hit restores full
opacity and restarts the timer. The bar fades with a defeated dwarf. Damage
that maps to the same fill frame has no drain animation.

## Host and multiplayer

The host decides when equipment becomes ready and which targets a swing hits.
The player requests a slot or an attack direction. Turning or holding an
attack can pause auto-attacks. Release, cancel, equipment changes or a lost
input end preparation. Manual release takes priority over a new automatic
swing, and both use the same recovery.

See [hotbar state](../../src/shared/hotbar.js), [melee resolution](../../src/shared/melee.js)
and [shared combat tests](../../tests/shared/hotbar_melee_test.ts).

## Cave-roaming playtest

In normal play the east corridor leads into natural caves. A roaming pack of
up to two spawns on reachable cave floor, out of sight and beyond the protected
spawn approach. A pack starts with a [skeleton](../../entities/skeleton.md)
or [zombie](../../entities/zombie.md) and may include a
[spider](../../entities/spider.md). A mob can investigate the last place it saw
a dwarf and move around obstacles. After the pack clears or retires, dwarves
have a quiet interval before the next pack.

A [cave bat](../../entities/bat.md) can spawn independently of a pack.
Use the [combat fixtures](combat-fixtures.md) for repeatable encounters.

## Sword streaks

The right-handed wipe travels counterclockwise. Add `?swing=left` to play the
left-handed wipe in reverse. Handedness changes the visual on that client.
The host still resolves hits from the weapon's attack arc. Each frame lasts
50 ms and the hit lands halfway through the 400 ms streak. A dark gray
overlay shades the sprite silhouette from the moment the attack starts. Once the streak
ends, the overlay drains top to bottom over half a second. Action inputs are
blocked through the swing and recovery.
Movement, sprint, and automatic pickup remain available.

See [sword streak assets](aseprite-and-spa.md#sword-streaks) for the source frames.
