# Training dummy

The [tutorial dungeon](../docs/features/tutorial-dungeon.md) has a stationary
practice target with space to approach from each side. A dwarf
with a ready sword can let it auto-attack or practice an aimed swing. The first
sword hit on the tutorial dummy opens the stair gate. The dummy flashes on contact and shows the stun shading after an
amber critical hit. It stays in place and survives repeated hits, so players can
practice timing and reach from the same position.

See [melee rules](../docs/features/hotbar-and-melee.md#melee),
[spawn-room placement](../src/shared/world-recipes.js) and
[repeated-hit and critical-hit scenarios](../tests/shared/hotbar_melee_test.ts).
