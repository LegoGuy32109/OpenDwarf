# Open Dwarf game bible

Use this guide to find what a player can do, what they can perceive, and how
the world responds. The [adventure direction](adventure-direction.md) describes
the experience the project is working toward.

## Find a rule

| Subject                                | Where to look                                                                                                                                                                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A creature or character                | [Cave bat](../entities/bat.md), [spider](../entities/spider.md), [skeleton](../entities/skeleton.md), [zombie](../entities/zombie.md), [Ulgar](../entities/ulgar.md), [training dummy](../entities/training-dummy.md), or the [entity directory](../entities/) |
| A world mechanic                       | [Movement](features/movement.md), [sight and memory](features/sight.md), [mining](features/mining-and-items.md), [placing](features/placing.md), or [melee](features/hotbar-and-melee.md)                                                                      |
| A social interaction                   | [Local speech and hearing](features/chat.md), [NPC conversations](features/npc-conversations.md), or [trade](features/inventory-and-shop.md#shop)                                                                                                              |
| A UI element                           | [Menu navigation](features/controls-and-ui.md#menu-navigation), [aim indicators](features/cursor.md), [hotbar](features/hotbar-and-melee.md), or [portrait controls](features/portrait-presentation.md)                                                        |
| A guarantee shared by several features | [Engine behavior](engine-behavior.md) for world ownership, time and reproducibility; [vocabulary](../CONTEXT.md) for shared terms                                                                                                                              |
| A place to practice                    | [Tutorial dungeon](features/tutorial-dungeon.md)                                                                                                                                                                                                               |
| Another feature                        | [Full feature index](../README.md#documentation)                                                                                                                                                                                                               |

## Where a change belongs

Put an entity's distinctive behavior in its record. For example, the bat record
explains what frightens it. The [sound feature](features/sound-events.md)
explains which actions produce sounds that creatures can hear. Link between the
two when an interaction depends on both.

Describe observable behavior and the conditions that matter. Include a pointer
to a test or source when it helps a reader check the rule. Put test setup and
scene directions in a fixture guide, such as [combat fixtures](features/combat-fixtures.md). Update the game
bible when a change alters that rule. A mesh optimization that preserves
appearance and interaction needs no edit to the sight rules.

## Design and evidence

Keep a decision when its reason helps someone make the next change. Record a
cross-feature tradeoff in [design constraints](decisions.md), and keep a local
reason beside the feature it explains. Once a plan ships, transfer its lasting
rules to their owners and remove the plan. Git retains earlier deliberations.
[Stress reports](stress-runs/README.md) preserve measured baselines together
with the builds and workloads that produced them. [Engineering priorities](engineering-priorities.md)
contains proposals for future work.

For implementation work, the [architecture overview](architecture.md) and
[worker primer](worker-primer.md) point to the relevant modules.
