# Host simulation and combat profiling

On the Phase 3 item-feed working tree based on `0e215fb`, the largest repeatable
cost in the 20-guest browser fixture was publishing each guest's view of the
world. Moving guests caused bursts inside the host tick. Stationary PvP
increased publication between ticks. Creature spawn and flight planning
produced separate spikes in the cave fixture.

## Host browser

The host ran Chromium 159 on Linux with 20 synthetic guests using real WebRTC
on the same machine. The authored 32×32 world used seed 9. Host-only timing
probes wrapped the existing simulation, networking and view functions. One
window kept the players stationary. In the next, ten neighboring pairs equipped
swords and repeatedly requested manual swings. After settling, all guests moved
south together. All 20 connections stayed open. The measured fight had 100
swing starts and 100 damaged-target records. A preliminary run without player
health produced no hits and was excluded from the PvP comparison.

| Measured work                                                                   | Stationary | Stationary PvP | Moving together |
| ------------------------------------------------------------------------------- | ---------: | -------------: | --------------: |
| Host ticks observed                                                             |        161 |            161 |             160 |
| Host tick p95 (ms)                                                              |        1.5 |            4.5 |            42.9 |
| Shared simulation p95 (ms)                                                      |        0.7 |            2.4 |             1.6 |
| Synchronous host networking p95 (ms)                                            |        0.8 |            3.2 |            42.3 |
| Full-state packets to all guests                                                |        320 |            660 |             480 |
| Full-state JSON, million characters                                             |       2.57 |           5.71 |            4.41 |
| Full-state publication outside host networking tick, mean ms per simulated tick |       2.47 |           6.10 |            3.08 |

Timers are inclusive and overlap. Timer precision and instrumentation affect
short calls. Full-state counts exclude motion, sounds, swing messages, and
transport overhead. Equipment changes, releases, and impacts all occur in the
PvP window. The synchronized movement exercises several viewers crossing tile
boundaries together and does not estimate the frequency of those spikes in a
typical session. These short windows do not measure capacity or phone FPS.

## Visibility-mask experiment

A host-only browser overlay reused the packed mask for the same authoritative
visible set and sight sample. In the stationary control, both runs sent 320
full states totaling 2,568,928 JSON characters; mean publication cost per
state fell from 1.241 to 0.722 ms. With 100 swing starts and 100 damaged-target
records in each fight, mean publication cost fell from 1.487 to 0.951 ms.
The second fight sent 740 states versus 660 in the first, so the result
supports reducing CPU per send. It does not establish a bandwidth or FPS gain.
In the moving window the overlay counted 160 misses and 320 hits. Host tick
p95 went from 42.9 to 44.5 ms; the movement spikes persisted. The integrated cache was subsequently checked
against uncached packets, including a [wall edit beside a stationary guest](../../tests/client/network_reveal_test.ts).

## Initial profiling priorities

1. **Recipient visibility and terrain in the host step.** In the moving window,
   the host prepared 160 full states inside its networking tick, plus 320 full
   states and 1,600 motion packets outside it. Scanning visible terrain outside
   the tick alone averaged 5.44 ms per simulated tick. In stationary PvP,
   packing visibility masks averaged 2.77 ms per tick even though the fighters
   stayed put. First validate the mask experiment at the per-peer boundary. Next isolate
   repeated terrain scans. Compare packet content
   when mining or placing a wall beside a stationary viewer, entering sight,
   changing view, and rejoining with pending reveals.
   [View construction](../../src/shared/view.js) · [Host publication](../../src/client/network-host.js)
2. **What triggers a full update during combat.** Separate a stationary
   equipped control, a missed release, a rejected release, and a confirmed hit
   before changing publication frequency. The guest action-completion path
   requests a publication for sword release, and a hit can request another.
   The host coalesces requests. Count sends as well as requests and measure
   guest time to visible damage, including simultaneous lethal hits and
   bystanders outside sight.
3. **Cave spawn ticks.** In a fixed room-seed fixture with one explorer and
   nineteen dwarves in the safe approach, pack and bat spawn checks came due
   on tick 40. Together they took 14.09 ms p95 in warmed Bun trials under
   shared workstation load. The isolated hidden-candidate filter took 4.71 ms
   p95. Preparing viewer positions and occupied entities once per search
   reduced that substep to 0.90 ms in a scratch experiment, preserving the
   ordered 423 candidates on that terrain. Confirm the result across seeds,
   visibility boundaries, terrain edits and newly spawned packmates before
   changing the rule. [Spawn filter](../../src/shared/cave-navigation.js)
4. **Bat response to noise.** A newly perched bat reacting to a rock break at
   its tile took 7.73 ms p95 versus 0.018 ms on a quiet call in the same
   20-dwarf fixture. This measures a separate event from the spawn tick.
   Count searches for hearing, escape distance, and goal selection under real
   mining or combat noise. Preserve which sound the bat follows and which
   escape tiles it can reach. [Bat hearing and flight](../../src/shared/cave-bats.js)

## Lower-priority costs

In three isolated Bun processes, a 20-player scene with ten simultaneous
duels took 0.063 ms p95 to resolve the impact tick. A forced full-state batch
for 20 warmed recipients took 3.98 ms p95. Browser melee p95 during the
landed-hit window was 0.50 ms. Preserve the current reach, wall, cleave and
simultaneous-damage rules while investigating publication.

Combat sound has a burst cost. A single pair exchanging hits generated four
events. Delivering those nearby to 20 listeners produced 5.6 kB of JSON. Ten
simultaneous pairs produced 40 events and 51.5 kB. In the browser fight,
sound fanout averaged 0.13 ms per simulated tick; its slowest observed send
batch was 4.9 ms over ten batches. These are host delivery measurements.
Audio mixing and sprite rendering on guest devices need a rendered-device run.

## Evidence and scope

Local raw captures and runnable probes are in
`exports/benchmarks/host-step-profile/repeat/` (browser baseline), its sibling `mask/` (scratch change), and
`exports/benchmarks/combat-profile/` (PvP, cave AI and sound). The cave probe
used 15 warmups and 80 samples per case in each of three processes. The
reported p95 is the median of the three process p95s. The PvP microbenchmark
timed 360 impacts and 90 snapshot batches per process. The motion benchmark
from the [item-feed report](2026-12-12-peer-item-feed.md) used the default
harness with combat disabled. Its results describe a different workload.

## Implemented changes

- Each host peer reuses its encoded visibility mask while its sight set and
  sight sample stay current. Motion and state share the check for remembered
  terrain. It compares visible chunk identities, versions and the remembered
  chunk references before skipping a scan. Packet comparisons cover edits,
  ore style, movement, resend, replacement, unload and reload. Computing a
  fresh field of view now retains the tile coordinates already obtained by the
  rays for wall and floor reveals. A differential probe checked 280 planar
  and multilevel observations, including the order of visible and remembered
  cells across negative coordinates, edits and chunk changes.
- A rejected guest sword release skips its redundant full-state publication.
  In the 25-tick, two-guest browser replay it sent four states totaling
  12,600 bytes, equal to idle, down from six totaling 18,900. A valid miss
  still sent six states and a hit sent eight. Suppressing publication after
  an accepted miss delayed its facing change by eight ticks for both the
  attacker and the bystander. Both still receive swing and recovery.
- Cave spawns prepare sight origins and occupants for each candidate search.
  The partner search refreshes the list after adding the first pack member.
  The shared single-level breadth-first search records visited coordinates by
  row, avoiding a string per attempted edge. It keeps the route order used by
  spawn selection and bat flight. Across three paired blocks of 80 warmed
  calls, 20-dwarf simultaneous spawn p95 fell from 10.97 to 4.14 ms. A bat's
  first nearby rock break fell from 13.34 to 7.17 ms. Eight scenarios had
  matching outcome hashes, including a 285-tick trace. An alternative change
  to stop the hearing search early had inconsistent tail results and was
  discarded.

The short-burst PvP traces are in `exports/benchmarks/combat-profile/pvp/`.
Paired creature samples are in `exports/benchmarks/combat-profile/mobs/candidate.jsonl`.

## Integrated 20-guest replay

The control includes the item-feed optimization. The candidate includes the
changes to view construction, terrain scans, combat updates and cave searches.
Each workload ran for about 160 ticks. All 20 peers remained
connected and both fights recorded 100 swings and 100 damaged targets.

| Host measurement                                          |     Control |   Candidate |
| --------------------------------------------------------- | ----------: | ----------: |
| Stationary, out-of-tick state publication (ms per tick)   |        2.67 |        0.46 |
| Stationary, host tick p95 (ms)                            |         1.9 |         1.6 |
| PvP, out-of-tick state publication (ms per tick)          |        4.78 |        1.09 |
| PvP, host tick p95 (ms)                                   |         4.1 |         3.4 |
| Moving, out-of-tick remembered terrain scan (ms per tick) |        6.24 |        0.09 |
| Moving, in-tick sight recomputation (ms per tick)         |        2.11 |        1.80 |
| Moving, host tick p95 / p99 (ms)                          | 32.5 / 56.5 | 37.5 / 52.2 |

The stationary windows sent identical state traffic (320 packets and 2,568,928
JSON characters). Fight traffic varied with callback timing. The focused
rejected-release replay above isolates the packet saving. During movement the
mean cost of rescanning unchanged terrain fell, but synchronized tile crossings
still triggered fresh sight and state publication for many peers in one host
step. The two tail percentiles moved in opposite directions. This run establishes
no improvement in movement spikes.

Raw local traces and a per-call summary are under
`exports/benchmarks/host-step-profile/{control-current,combined}/` and
`exports/benchmarks/host-step-profile/summarize.py`.

A further browser experiment precomputed the paths of the planar sight rays.
It reduced in-tick sight work from 1.80 to 1.47 ms per simulated tick, but
movement tick p95 went from 37.5 to 40.1 ms and p99 from 52.2 to 45.2 ms.
The working tree retains the simpler shared sight calculation.

A separate replay grouped each moving host tick by the number of recipients
whose sight was rebuilt inside that tick. All 20 guests stayed connected.

| Rebuilt views | Ticks observed | Median host tick | Median time publishing state |
| ------------: | -------------: | ---------------: | ---------------------------: |
|             0 |            144 |           1.5 ms |                       0.0 ms |
|             1 |              8 |           5.8 ms |                       3.8 ms |
|            19 |              8 |          63.3 ms |                      60.0 ms |

On the 19-view ticks, sight computation accounted for a median 31.0 ms within
publication. This identifies a specific condition for evaluating future changes:
many viewers crossing on the same simulation step. The grouped timing has its
own instrumentation and run-to-run variation. Compare rows within this replay.
Raw per-tick groups are in `exports/benchmarks/host-step-profile/crossings/move.json`.

The first full Chromium run failed guest movement convergence and opening
Ulgar's menu. Both passed three isolated retries. The movement fixture now
keeps players in mutual sight and measures prediction over a fixed distance.
The conversation fixture waits for the speaker's tab to receive its position
and facing before pressing interact. Both specs passed five times with four
workers (40 cases). All 865 unit tests passed with a disposable libSQL server,
including the 19 store contracts skipped in the first run. The real Xirsys
host/guest check passed with its credentials available.

A subsequent full run exposed an unrelated sound-range fixture timeout while
walking the listener into position. The fixture now places the listener beyond
hearing range and waits for the guest to observe its position before the host
walks. Both sound specs passed five times with four workers.
