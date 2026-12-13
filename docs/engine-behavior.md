# What a world remembers

**One host owns the adventure.** Guests can act in the same world. The host
decides which actions take effect. A disconnected guest can try to rejoin the
running host. When the host goes away, the session ends.
[Session behavior](features/networking.md)

**Play advances in world ticks.** A slow display can draw fewer frames while
the world advances. Guests can see their dwarf start moving before the host
responds. The host's result settles collisions and contested actions. If two
dwarves reach for the last item, only one can acquire it.
[Movement](features/movement.md) · [Contested pickup test](../tests/shared/world_builder_test.ts)

**A recipe describes the beginning.** Loading the same serialized recipe
restores its authored terrain, initial entities, drops and spawn points. With
the same generator and seed, exploring chunks in a different order yields the
same terrain. During the session, mined or placed tiles survive a chunk
unloading and loading again. A recipe cannot resume a played adventure.
[World building](features/world-building.md) · [Generation tests](../tests/shared/generation_test.ts)

**Creatures can make different choices on the same map.** For example, a
startled bat can choose among escape directions. A map seed helps reproduce
the cave. Reproducing a particular flight also requires its starting state,
the sounds it heard and its random choices.
[Cave bat](../entities/bat.md) · [Bat behavior tests](../tests/shared/cave_bats_test.ts)
