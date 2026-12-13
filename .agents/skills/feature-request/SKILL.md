---
name: feature-request
description: Design and verify an Open Dwarf feature or engine extension. Use when Josh asks to shape a feature request, demonstrate an extension difficulty, or test whether an engine change makes future work easier.
---

# Feature request

Begin with one situation a player or feature author should be able to handle.
Follow it from the request through the real entry point to an observable
outcome. Scale the investigation to the uncertainty. A UI change might need
one interaction check. A change to world rules and multiplayer delivery needs
evidence on both sides of that boundary.

## Grill with evidence

Read the owning game bible page, the code that currently decides the outcome,
and the closest test. Bring one concrete example to the first design round.
For a new feature, distinguish the missing player capability from any
engineering obstacle. For an engine improvement, attempt a small representative
extension on the baseline. Show the duplicate rule, unrelated edit, or setup
that makes the change difficult. If the existing extension point works well,
use it.

For example, suppose a dwarf waves across a wall. Inspect how speech and sight
already select their audiences. Then ask Josh, “Can the other dwarf see the
wave in their log? I recommend that a silent gesture follows sight.” Once
visibility is settled, ask what a dwarf who walks into sight halfway through
the gesture should see. A developer can discover the existing hearing radius.
Josh decides what the gesture means.

Ask independent questions in the same round. Give a recommendation and its
player-visible consequence for each. Read back the agreed behavior, deferred
choices, and a concrete acceptance scenario. Record agreed future behavior as
**planned** on its owning page. When Josh requests design or review, end there
and wait for implementation authorization.

## Set the comparison before editing

Record the base revision and any relevant working-tree changes. If a prototype
already exists locally, distinguish its costs from the clean baseline. Choose
the smallest workload that exercises the claimed improvement.

| Question | Baseline evidence | Candidate comparison |
| --- | --- | --- |
| What will players gain? | Run the existing journey or capture a failing acceptance case. | Repeat the journey through the normal controls and observe the agreed result. |
| What will the next author gain? | Attempt the extension. Record the rules the author must locate, changes outside the feature, and how they can test it. | Repeat the task and identify steps removed, steps retained, and new concepts the author must learn. |
| What could this cost at runtime? | For a hot path, identify the affected budget, such as host tick time, bytes per recipient, or frame time. Record the workload and ordinary variation. | Repeat on the same device and build configuration with the same world, participants, inputs and relevant random choices. Report the observed spread. |

Agree on what evidence would change the decision. A new per-guest scan, for
example, warrants a crowded-room measurement. An edit to menu wording usually
needs a layout check. If the baseline cannot be reproduced, state which claim
the comparison can support.

## Assign independent work when useful

For authorized parallel work, the coordinator defines the scenario, shared
interfaces, file ownership, and integration order before dispatch. A practical
split for a feature crossing the host boundary is:

- **World and simulation agent.** Implement the rule with controlled world
  inputs. Prove its effect through the same simulation entry point used in play.
- **Client and multiplayer agent.** Connect real input, host validation,
  recipient selection, and presentation. Show what two differently situated
  players actually receive.
- **Independent verifier.** Capture the baseline first. After integration, use
  the public entry points and ordinary repo docs to try a related variation the
  implementers have not rehearsed. Report any undocumented setup, duplicate
  policy or unrelated module edit the variation required.
- **Coordinator.** Review the combined diff, reconcile contracts and run the
  integrated checks. Keep an abstraction only when the comparison justifies
  both its maintenance cost and its runtime cost.

Scope exploratory creatures, actions, or permissions to temporary fixtures.
Shipping any of them is a product decision. For a small feature, one agent
can do the work and state the limits of its own verification.

## Prove the result and close the request

Exercise the smallest meaningful path first. For a gesture, inspect the data
sent to a visible observer and to an observer behind a wall. Then use a browser
journey to prove input and presentation together. For a timing rule, advance
world ticks. Supply random choices when a terrain seed alone cannot reproduce
the scenario.

Check the test's sensitivity where a false pass would matter. In an isolated
working copy, temporarily deliver the gesture to both observers. Confirm that
the intended assertion fails, remove the deliberate fault, and rerun. Compare
the baseline and candidate costs, including any extra work shifted to another
module or peer. Report uncertainty when the difference falls within run-to-run
variation.

Finish with the agreed outcome, before-and-after evidence, remaining cost,
and checks passed, failed or skipped. For engine work, say what the independent
author could actually add. Run the repo verification and applicable browser
checks. Update the game bible when observable behavior changes. Keep a
cross-feature decision only when its rationale will help a future author.
