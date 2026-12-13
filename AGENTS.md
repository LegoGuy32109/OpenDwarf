# Open Dwarf

Use the [game bible](docs/README.md) to find current behavior and design intent.
When Josh says “grill with docs”, use the work-portal/mattpocock [grill-with-docs](https://github.com/mattpocock/skills/blob/HEAD/skills/engineering/grill-with-docs/SKILL.md) skill and record agreed behavior in the owning game bible page.
Read `README.md` and `docs/architecture.md` before changing client or network
code. Document changes to shared mechanics or UI in the owning feature page,
and changes specific to a creature or character in its `entities/` record.
Index new feature pages in the README and new entities in the game bible.
A refactor that preserves behavior usually needs only code and tests.
`main` is the client-first Bun demo. Older periods of the project live on
`legacy/*` branches, which the admin panel does not list. A detached
`legacy/webgl-version` worktree may be used for comparison, but the Rust engine
stays on that branch.

Keep browser code in plain JavaScript with JSDoc types. Keep server code in TypeScript on Bun. Serve browser files without a build step. Use custom CSS and keep
runtime dependencies small.

## Code quality

Apply these principles when changing code. Fallow checks are optional. See
`docs/features/code-quality.md` for analysis methods and limitations.

- Give each function a clear operation or policy. Extract helpers at meaningful
  boundaries, with names that explain their purpose. Keep coordinating code
  readable and execution order explicit.
- Share repeated behavior, test setup, and assertions when they express the same
  rules. Keep each test's scenario and expected result visible.
- Keep shared simulation code independent of browser and server modules. Compose
  client features in the client hubs. Keep dependencies directional and public
  interfaces small.
- Remove obsolete code, exports, and dependencies in the area being changed.
  Check dynamic imports and runtime entrypoints before declaring code unused.
- Keep logic directly testable with explicit inputs and controlled services. Use
  unit tests for rules and browser tests for interaction and delivery.
- Keep input validation, authorization, and failure handling explicit at system
  boundaries.
- Consider allocation, traversal, and call overhead in frame loops, simulation
  ticks, and mesh generation. Evaluate refactors for readability, behavior, and
  runtime cost.

Use findings and scores to identify questions worth investigating. Choose
changes based on the code's purpose and supporting evidence.

Run `bun run verify` before pushing. The local pre-push hook can be installed
with `bun run hooks`. Browser specs are optional: `bun run e2e:smoke` runs
the smoke tier in about a minute, and `bun run e2e <spec>` runs one spec. Run
them when asked, or when a change to rendering, controls, or networking needs a
browser check; the full suite runs nightly. Specs wait in world ticks, never in
time (`docs/features/testing-and-evidence.md`), and a new or changed spec passes
`--repeat-each=5`. When several worktrees run e2e at once, set a distinct `PORT`
for each, such as `PORT=8112 bun run e2e`, because Playwright reuses any
server already on its port.

## Deploy

Client changes never need a deploy. Deploy only when shell code changes, with
`bun run deploy` (try `--dry-run` first). It refuses on a dirty tree or a
pending `od-prod` migration, and it records a Shell deploy. Never deploy from a
worker without being asked.

A pushed branch is a preview: `https://od.joshhale.me/b/<branch>` (no slashes in
the branch name). Production `/` serves main, which changes only with
`bun run od promote <label|branch|sha> --prod`. After a promotion or a shell
deploy, run `bun run smoke`: a headless host and guest must join on production
with no page errors.

## Evidence

A ticket with a visible change needs screenshots, and an interaction needs a
short video. In an e2e spec, call `evidenceShot(page, "<name>")` from
`tests/e2e/evidence.ts`. Run the spec with `EVIDENCE=1 bun run e2e <spec>`.
Screenshots go to `exports/evidence/`, and Playwright records each test's
`video.webm` under `exports/playwright-results/`. Publish them with:

```sh
bun run evidence:publish <issue>-<slug> exports/evidence/<name>.png \
  exports/playwright-results/<test>/video.webm=<name>.webm
```

The script commits the files to the orphan `evidence` branch, adds a GIF preview
for each video, and prints Markdown to paste into the issue and pull request.

## Orchestration

Tickets run as Orca workers. Workers read `docs/worker-primer.md`; the brief
they get is `docs/orca/worker-brief.md`. The coordinator uses:

```sh
export ORCA_RUN=<run id>
bun run orca start --issue <n> --slug <slug> --title "<title>" [--base <branch>] [--notes notes.md]
bun run orca wait     # one waiter per run; returns only worker reports
bun run orca merge --pr <n> [--comment "..."] [--map <n> --decision "- [Title](url) — gist"]
```

`merge` squash-merges, deletes the branch, releases the worker, removes its
worktree, pulls, and adds the decision to the map.

Write contracts before starting parallel workers. When several tickets share a
module or an API, the coordinator first commits the interface (types, route
shapes, empty test files), so the tickets can run at the same time instead of
waiting on each other. Keep a ticket to one session; split anything larger.

## Media

Music and other large assets live in the `opendwarf` R2 bucket, and the shell
serves them at `/media/<key>` (ADR 0007). The `media/` folder mirrors the
bucket: `media/index/*.json` is tracked, and everything else in it is
git-ignored. `bun run media convert <folder>` turns mp3s into 64 kbps Opus,
`bun run media hash` fills the index hashes, and `bun run media upload`
sends changed files (R2 keys in `.env`). New content never needs a shell deploy.
