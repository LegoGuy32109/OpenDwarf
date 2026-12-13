# Testing and evidence

```sh
bun run verify
bun run e2e
bun run hooks
```

`verify` checks formatting, lint, types, and deterministic world tests. The Git
pre-push hook and the merge gate run the same task. A nightly CI run also runs
Playwright in Chromium. The Playwright tests compare desktop and phone
screenshots and exercise the WebRTC connection. Run
`bun run e2e --grep 'host and two joining tabs'` to check one host, two
joining tabs, and each tab's view of remote movement on this machine. The shared
tests also replay delayed and reordered snapshots with a fixed schedule. A
system Chromium installation is used when present. Otherwise Playwright
launches its pinned headless shell. The smoke and nightly browser jobs install
that shell with its system dependencies using `--with-deps --only-shell chromium`.

## Checks that need services

The default local run skips 19 Turso store contracts when the test process
has no `TURSO_DB_URL` and `TURSO_DB_TOKEN`. The same contracts also run
against the memory store. To exercise the SQL adapter locally, run a disposable
libSQL server and pass its URL and a dummy token to verify:

```sh
docker run -d --rm --name od-store-check -p 127.0.0.1:8697:8080 ghcr.io/tursodatabase/libsql-server:v0.24.32
TURSO_DB_URL=http://127.0.0.1:8697 TURSO_DB_TOKEN=local-test bun run verify
docker stop od-store-check
```

The store tests write promotions, session history and leases. Use a fresh
database. CI uses the dedicated `od-test` database. The real Xirsys browser
case needs `XIRSYS_IDENT`, `XIRSYS_SECRET` and `XIRSYS_CHANNEL` in the
environment of `bun run e2e tests/e2e/xirsys.spec.ts`. Playwright starts a
second server on `PORT + 1` for that connection. Other multiplayer cases use
the local relay.

## Unit tests for a diff

```sh
bun run test:changed [--base main]
```

The task selects unit tests by tracing imports back to files changed in Git
against the base (default `main`). It also runs the lint tests and tests that
load input files at runtime. `bun run verify` and the pre-push hook run the full
unit suite.

Browser specs are not chosen by diff. They import almost nothing from `src/`, so
no import graph links client code to a spec, and Playwright's `--only-changed`
has the same limit. They run in two tiers instead:

- **Smoke** (`bun run e2e:smoke`, about a minute): the specs tagged
  `{ tag: "@smoke" }`, one per journey: boot and the boot-error page, a join
  through the relay and over WebRTC, the host mining, a guest placing stone, the
  phone layout, reliable chat under loss, a build under `/b/<branch>/`, and a
  phone join link. `.github/workflows/smoke.yml` runs it on every pull request
  and push to main. It is not a required check yet.
- **Full** (`bun run e2e`): every spec. `.github/workflows/e2e.yml` splits it
  across four runners with `--shard=i/4`, one worker each, nightly on main, by
  hand, and on a pull request with the `e2e` label. A failed nightly run opens
  or updates an issue. `bun run e2e --shard=1/4` runs one quarter locally. On
  a workstation it runs four workers, about 3.5 minutes for the whole suite;
  `E2E_WORKERS=n` changes that.

Neither tier blocks a merge: the merge gate in `ci.yml` is `bun run verify`. A
smoke test must stay fast; one that grows past a few seconds moves to the full
tier. A new or changed spec passes `--repeat-each=5` before it merges. A flaky
spec gets `test.fixme` and an issue, never retries.

## Session lifecycle coverage

Use a controlled clock in `tests/server/session_routes_test.ts` for heartbeat
expiry. A quiet host drops out of the live list and can return. Explicitly
ending a world closes it to new guests with HTTP 410.

Use two browser contexts in `tests/e2e/game.spec.ts` for a connected guest
losing its host. Close the host tab while its context is still alive so its
unload request can reach the server. In `tests/e2e/direct-join.spec.ts`, the
guest misses the goodbye. The test holds its next join request so it can check
what the guest sees both before and after the server confirms the ending.
`tests/e2e/base-path.spec.ts` opens a missing invite and plays in a fresh world
on the same build.

## Interact logic coverage

`tests/client/interact_test.ts` covers explicit NPC and pickup priority, grid
confirmation, panel priority, and placement dispatch with a fake context and
real world rules. `action_input_test.ts` covers held targets, lease renewal
intents, turns, gesture cancellation, single release dispatch, and interruption.
`tests/shared/held_actions_test.ts` proves host mining and throwing rules with
controlled world ticks. Explicit legacy fixtures retain their 3D rule coverage.

Browser journeys prove delivery and real input through the combined adapters.
`mining.spec.ts` covers host/guest holds, turn retargeting, forward tunneling,
and pointer cancellation. `integrated-portrait.spec.ts` exercises a guest's
simultaneous movement and action fingers through actual pointer routing and
host-authoritative flight. `planar-streaming.spec.ts` checks mining and release
placement across chunk unload/replay, plus an actual keyboard stone throw.
Portrait screenshots use Chromium phone emulation with explicit safe areas.
Gamepad specs emulate browser controller reports. They do not claim physical
iPhone or controller hardware testing.

## Browser specs wait on game time

`openWorld` and page navigation can finish before asynchronous game startup.
Call `await ready(page)` for each host and guest before `readWorld` or polling
game state. Joining fixtures also wait for the assigned peer ID before the host
edits that participant. A test that inspects the loading screen instead waits
for the specific startup stage it needs. After startup, wait for the state being
tested or for world ticks. Sleeps and retries can hide readiness races.

World time follows the wall clock and drops whatever a slow frame cannot catch
up on, so a fixed sleep or a time limit lets less of the game happen on a loaded
machine or a CI runner. Specs therefore never sleep, read the clock, or set a
timeout. They wait with `tests/e2e/time.ts`, and every wait is bounded in world
ticks, so a wait that cannot succeed fails after the same amount of game on any
machine:

- poll the state they check, which is the first choice: `expect.poll` for state
  that arrives within a few frames, `waitFor(page, check, { maxTicks })` for
  game progress such as a tile being mined;
- `holdUntil(page, key, done, { maxTicks })` to walk until a position or other
  state is reached;
- `waitTicks(page, n)` when game time must pass, such as proving nothing
  happens;
- `waitFrames(page, n)` when the frame loop must read input or redraw the UI.

The default bound is 200 ticks, 10 s of game time. The only time limits are in
`playwright.config.ts`: they end a page that has hung, and a passing spec never
waits for them. Assertions count ticks, not milliseconds or frames per second.
For example, the check that remote motion is continuous allows a fixed distance
per tick between two drawn samples, so sparse frames widen the allowance instead
of failing it.

`tests/lint/e2e_wall_clock_test.ts` fails `verify` on `waitForTimeout`,
`setTimeout`, `setInterval`, `performance.now`, `Date.now`, `timeout:` or
`test.slow` in a spec. A spec about a real-time feature (a join attempt that
expires, speech revealed in real time) keeps the call with a
`// wall-clock: <reason>` comment, or uses Playwright's `page.clock`. A spec
constructs its world through `tests/e2e/world.ts`. NPCs are absent unless the
fixture requests one with `npc: true`. The manual `__od` tool is not a scripted
test API. See [world building](world-building.md) for custom definitions and the
headless simulation runner.

## Group stress run

The live group capacity target is a laptop host with twenty phones joining
by QR code and moving concurrently. A synthetic group run measures host load;
a real-device run also exercises phone rendering and the venue uplink.

For current continuous movement, start a dedicated local server and run:

```sh
bun --no-env-file scripts/benchmark-motion.ts --url=http://127.0.0.1:8000 --count=20 --rendered=4 --duration=60 --world=16 --rate=10 --seed=9
```

The benchmark measures actual x/y movement, both channel queues and payload,
frame timing, prediction corrections, and chat delivery. The URL is required;
the script does not start a server. `--duration=900` gives a 15-minute hold. The
host and four guests render WebGL. Other guests connect without rendering. Use
`--rendered=19` for host plus 19 rendered guests, `--world=32` for the larger
world, or `--view=master` to compare master view. `--rate=20` is a harness-only
experiment. Josh selected the live 10 Hz default after the
[September comparisons](../stress-runs/2026-09-30-protocol-split.md), followed
by the [15-minute group run](../stress-runs/2026-09-30-protocol-sustained.md).
Those results predate the current terrain reveal deltas.

By default each browser delays game-message delivery by 50 ms, approximating 100
ms round trip without changing ICE or physical packet delay. Add
`--jitter=20 --loss=0.01` for jitter and 1% replaceable motion-message loss.
Reliable state/chat/input are not dropped. These conditions do not simulate
physical SCTP loss. Reports and traces land under ignored `exports/benchmarks/`.
Run browser workloads sequentially and keep served files unchanged during a run.
Per-peer build timings need careful interpretation: `filterMs` includes sight
and reveal work, `encodeMs` measures only `JSON.stringify`, and `sendMs`
measures the synchronous channel call. Wire record construction, terrain RLE,
and visibility packing occur outside `encodeMs`. `encodedChars` counts
JavaScript string units, not UTF-8 bytes. Use data-channel byte counters for
payload rates. Reviewed summaries belong in
[stress-run reports](../stress-runs/README.md). The older `bun run stress`
runner remains for historical comparisons, but its committed-step movement
counters do not measure continuous movement correctly.

`bun run capture:sync` records a five-second visual comparison from the host
and the 20th peer against the deployed site. All 20 peers use WebRTC, while the
host and 20th peer render WebGL. The script places players on separate walkable
cells, uses `/master` and the same zoom on both views, and records randomized
movement. It writes individual and side-by-side MP4 files plus a movement
manifest under ignored `exports/visual-sync/`. Pass
`--url=http://127.0.0.1:8000` for a server already running locally or
`--delay=<milliseconds>` to change the per-message application delay.

## Evidence

A ticket with a visible change needs screenshots, and an interaction needs a
short video; `AGENTS.md` says how to capture and publish them.
