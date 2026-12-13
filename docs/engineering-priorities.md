# Engineering priorities for guided adventures

These are proposals. The [adventure direction](adventure-direction.md) records
the product goals. Use the [documentation guide](README.md) to find shipped
behavior and accepted decisions.

## Engine extension points

Use delegated administration as the first test of the existing host boundary.
A guide action should enter as an intent from an identified participant.
Resolve that participant's grant on the host at execution time, including when
the guide uses the host device. Keep the resulting world mutation in the shared
simulation so a headless test can reproduce it. Decide the lifetime of a grant
before adding reconnect behavior. The existing master camera selects a view,
and the shell dashboard operates the deployment. Each has a different scope.

Use speech as a worked example for social features. Follow submission in
[chat input](../src/client/chat-input.js), recipient selection in
[chatView](../src/shared/chat.js), and delivery in
[the host](../src/client/network-host.js). Compare the result with
[the shared chat tests](../tests/shared/chat_test.ts). An emote can reuse the
host tick and participant identity, but a visible gesture needs its own
perception rule. A player across a wall may hear a remark and miss the gesture.
Give that rule explicit inputs and test its output before adding animation.

Extract recipient projection from the host one feature at a time as a second
caller or test needs it. Keep connection recovery and send order explicit.

## CI and delivery

Read [verify](../.github/workflows/ci.yml), [smoke](../.github/workflows/smoke.yml)
and [nightly E2E](../.github/workflows/e2e.yml) for the actual triggers.
Compare recent successful runs on similar revisions. Record median and p95
time to PR feedback, runner-minutes, browser setup time and the duration of the
slowest shard. A slow browser installation suggests testing a cache keyed to
the browser version and runner image. A consistently slow shard suggests
redistributing specs. Evaluate each against both latency and cost.

Keep deterministic unit coverage in verify. For a proposed required smoke
check, review first-attempt failures and classify product failures, flaky
specs and runner failures. Document the observation window and decision in
[testing and evidence](features/testing-and-evidence.md). Keep promotion smoke
as a separate check of the served build and real connection path.

## Testing strategy

| Contract to settle                                | Fastest useful check                                                                                                         | Browser proof                                                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Only a current guide can perform a guide action   | Exercise the same intent before grant, after grant and after revocation. Check world state and acknowledgment.               | Promote one of two guests. Verify the other guest retains ordinary controls.                                    |
| Hearing and sight can produce different audiences | Place viewers on opposite sides of a wall. Inspect each recipient's outbound speech and emote records, including identities. | Move a listener into sight while speech is active and verify the displayed gesture follows its agreed lifetime. |
| A guest can rejoin a running host                 | Apply grant and world edits around disconnect in a fixed tick sequence. Check the reconnect policy and authoritative state.  | Rejoin while another participant continues playing.                                                             |

Use one end-to-end journey per new boundary and keep ordering permutations in
headless tests. For an intermittent failure, capture the starting recipe, inputs and relevant
random outcomes. A terrain seed alone cannot reproduce every creature choice.

## Performance

The [20-peer sustained run](stress-runs/2026-09-30-protocol-sustained.md)
measured movement on an earlier revision with a host, four rendered guests and
sixteen synthetic guests on one machine. Repeat a comparable baseline on the
current revision, then add clustered speech, dropped items, terrain edits and
players crossing sight boundaries. Record tick p95/p99, raw frame times,
per-recipient projection cost, bytes by channel, and time for send queues to
drain after a burst.

Start profiling at the host's per-peer item filtering and serialization.
If unchanged items dominate, compare change tracking with the current path
under both stationary and moving viewers. A viewer entering sight must receive
an unchanged item. If newly exposed terrain dominates frame spikes instead,
compare mesh rebuild counts with the [render benchmark](features/render-performance.md)
and measure action-to-visible-result latency on a real phone.
