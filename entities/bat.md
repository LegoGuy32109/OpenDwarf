# Cave bat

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

## Implementation and tests

Change flight choices and spawn behavior in [cave-bats.js](../src/shared/cave-bats.js).
The [bat scenarios](../tests/shared/cave_bats_test.ts) exercise sealed walls,
corners, exhaustion, escape duration and independent spawning. For how the
game represents and delivers sounds, see [sound events](../docs/features/sound-events.md).
