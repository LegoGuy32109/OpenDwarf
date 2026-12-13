# Host cost of publishing dropped items to 20 guests

The host publishes each guest's visible drops and equipment on the simulation
tick. At revision `0e215fb`, each recipient copied every dropped stack before
filtering for sight, then encoded the visible list to discover whether it had
changed. The candidate filters the live entries first. It compares their
identities and the store's mutation counter before encoding. A change outside
the guest's sight still sends no packet. A guest moving into sight receives
the existing stack immediately.

## Isolated publication cost

Bun 1.4.5 on Linux, Intel Core i7-1365U. Each sample publishes to 20 peers,
one in master view. Each entity viewer sees half of a 16×16 field. The
measurement includes the players' equipment feeds. It excludes network I/O and
the packet digest calculation. Each process warms up for 50 ticks and measures
300. The table gives the median of three paired runs on the same machine.

| Scenario                             | Baseline p50 / p95 / p99 (ms) | Candidate p50 / p95 / p99 (ms) | Packets per run |
| ------------------------------------ | ----------------------------: | -----------------------------: | --------------: |
| No drops                             |         0.018 / 0.029 / 0.050 |          0.019 / 0.030 / 0.042 |              80 |
| 256 drops, stationary viewers        |         2.151 / 3.436 / 3.909 |          1.183 / 1.737 / 2.384 |              80 |
| 256 drops, sight changes each tick   |         2.244 / 3.565 / 4.547 |          1.530 / 2.259 / 2.780 |           6,711 |
| 256 drops, one stack grows each tick |         2.026 / 3.132 / 3.635 |          1.663 / 2.461 / 3.193 |           3,741 |

The baseline and candidate emitted identical packet counts and SHA-256 digests
of the ordered messages in every scenario, including warmup. Moving and
stationary viewers exercise separate invalidation conditions. The empty world
provides a control for the equipment and loop overhead.

## Browser workload

Local Chromium 159.0.8154.58 with software WebGL, one rendered host, four
rendered guests and sixteen synthetic guests. Guests joined sequentially,
then moved together for 45 seconds in a 16×16 authored world with 50 ms of
application delivery delay, seed 9, 10 Hz motion, zero injected loss or jitter.
The original driver checked the support floor for empty walking lanes. All
20 guests joined its first run, but it stopped before movement. The corrected
driver finds lanes on the play plane and uses WASD on both revisions.

| Run                                                        | Host rolling mean frame p95 (ms) | Longest frame (ms) | Reliable / motion (MB/s) | Peak summed queue (kB) |
| ---------------------------------------------------------- | -------------------------------: | -----------------: | -----------------------: | ---------------------: |
| Baseline, no added stacks                                  |                            107.2 |              566.6 |            0.556 / 1.034 |                    309 |
| Baseline, 256 stacks, repository verification also running |                            161.3 |              766.6 |            0.661 / 0.870 |                    397 |
| Candidate, 256 stacks                                      |                            104.6 |              516.7 |            0.645 / 1.035 |                    198 |
| Baseline repeat, 256 stacks, verification idle             |                            113.9 |              833.3 |            0.702 / 0.962 |                    273 |

In each completed hold all 20 guests moved, every sampled connection stayed
open, all three chat checks passed, and the final sampled queue was empty.
The observer traces recorded zero fast steps. The candidate had 14 observer
sampling gaps over 200 ms and the idle baseline repeat had 71. A separate
candidate attempt was interrupted before the report was written and is excluded.

The isolated measurement supports the item-feed change. The browser results
show the game still slows substantially under this load. The frame column is
a percentile of rolling means. Per-frame tails, simulation tick p99 and the
time until a real phone displays an action need separate measurements. The
idle baseline and candidate each have one completed browser hold. These runs
cannot establish a repeatable FPS gain, maximum player count, or physical
uplink requirement. The next profiling target is the host simulation step.
Its median sampled smoothed cost was 24.9 ms in the idle baseline repeat and
18.8 ms in the candidate; that timer includes multiple operations.

Raw traces are under `exports/benchmarks/` with UTC run IDs
`2026-12-13T04-16-26-212Z`, `2026-12-13T04-18-18-557Z`,
`2026-12-13T04-21-24-588Z` and `2026-12-13T04-22-45-534Z` in table order.
The six isolated measurements are in `2026-12-13-item-feed/` under that
directory.

## Reproduction

Run `bun --no-env-file scripts/benchmark-item-feed.ts` on each revision,
copying the same benchmark script into the baseline checkout. For the browser
workload, start a local game server and run the following from the checkout
under test. Use the same benchmark driver on both revisions.

```sh
PORT=8466 OD_LOCAL_BUILD=1 SIGNALING=local bun --no-env-file main.ts
# In a second terminal
bun --no-env-file scripts/benchmark-motion.ts --url=http://127.0.0.1:8466 \
  --count=20 --rendered=4 --duration=45 --world=16 --drops=256 --seed=9
```
