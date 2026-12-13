# Combat fixtures

## Authored chambers

Open `?harness=1&combat=1&encounters=1&layout=room`. Follow the east corridor
from the spawn room. The first north opening leads to the
[skeleton](../../entities/skeleton.md), the next south opening to the
[zombie](../../entities/zombie.md), and the third opening, south at x=36, to
the [spider](../../entities/spider.md). Use these chambers to repeat a charge,
retreat or hit from a known position. Their occupants pursue dwarves in sight
inside the chamber and recover at home after defeat once the spot is clear.
Add `&combatAudio=1` to enable combat cues in the harness.

## Roaming encounters

Use `?harness=1&combat=1&cave-mobs=1&layout=room` to exercise the ordinary
cave encounters in the harness. Follow the east tunnel beyond the safe approach
and look for a roaming pack. The world can also spawn a [bat](../../entities/bat.md)
independently. Use the authored chambers when a test needs a specific enemy
at a fixed location.

See the [room definitions](../../src/shared/encounter-rooms.js),
[roaming encounter tests](../../tests/shared/cave_encounters_test.ts) and
[spider attack tests](../../tests/shared/spider_test.ts).
