# Shell and builds

The shell records live sessions and telemetry summaries in Turso (see
[sessions and signaling](sessions-and-signaling.md)).

## Build routes

`src/server/builds.ts` serves the build pages. `/b/<name>` resolves `<name>` as
a label, then a branch, then a commit SHA of 7 to 40 hex characters. A branch
becomes its latest commit through the GitHub API (`GITHUB_TOKEN` when set),
cached for 60 s; a commit never changes, so its lookups and its page stay cached
for a day. The shell fetches that commit's `public/index.html` from jsDelivr,
sets `<base href>` to the commit's `public/` folder on jsDelivr, and fills the
build config with base `/b/<name>/`, an empty `api` (the shell), the label, and
the commit. `/`, `/host`, and `/join/<session>` serve main, the latest
promotion, the same way with base `/`; before the first promotion they show a
short message. An unknown name gets a 404 page that links to `/admin`.

Remote game routes first return a small loading terminal from the installed
shell, before reading promotions or fetching a build page. Its inline script
requests the same path with `__od_page=1`, preserving the original query. That
request follows the build resolution above and returns the selected commit's
complete HTML with its original status. The terminal hands that document to the
browser without changing the visible URL. The initial terminal response is 200
even if resolution later fails. The terminal reports a failed request and offers
retry. Invalid page paths still return 404 immediately.

The local build serves its page directly. The early terminal is described in
[startup terminal](startup-terminal.md). Changes to its shell delivery need a
shell deploy. Changes to a build's loading stages need a new client build.

The shell reads the early loading page and its favicon assets from disk.
`/favicon.ico` serves the 32px PNG, and the initial page retains its icon links.
Game assets come from the CDN, except for the build `local` and the admin
dashboard. `bun run dev` sets `OD_LOCAL_BUILD=1`, so `/` and `/b/local` serve
the working tree, with `/js/`, `/css/`, `/assets/`, and `/src/` read from disk.
Playwright starts its server the same way, so e2e specs run the working tree.
`/b/<sha>` still loads from jsDelivr under `dev`, which needs a pushed commit.

## Build base path

A build can be served under a path such as `/b/test/`, with its files on another
origin ([ADR 0004](../adr/0004-shell-serves-builds-from-commits.md)), so the
client assumes neither. `public/index.html` names its CSS and scripts with
relative paths. A `<base href>` in the page says where they live; the Bun
shell serves them from `/`, and the shell sets it to the build's file origin.
The shell also fills `<script id="od-build" type="application/json">` with
`{"base", "api", "label", "commit"}`. `src/client/build.js` reads it: `base` is
the page's path prefix and `api` is the API origin. Without that script the base
is `/` and the API is the page's own origin.

Routes are read under the base: `<base>` starts a world host, `<base>host` lists
worlds to join, and `<base>join/<session>` joins one. A join link and its QR
code carry the base, so a guest opens the host's build. The client calls
`<api>/api/v1/...`; the Bun shell answers the same routes at `/api/v1/` and at
their older `/api/` paths. `/api/v1/qr/<session>` encodes the `link` query
parameter when it ends in `/join/<session>`, and its own `/join/<session>`
otherwise. Browser code names no absolute `/css`, `/js`, `/src`, `/assets`, or
`/api` path except through this config. `tests/e2e/base-path.spec.ts` serves the
page at `/b/test/` with its files from a second local port.

## Shell database

The shell keeps labels, promotions, shell deploys, sessions, and telemetry
summaries in Turso (see ADR 0004). `migrations/` holds numbered SQL files.
`bun run db:migrate` applies the pending ones to the database named by
`TURSO_DB_URL` and `TURSO_DB_TOKEN` in `.env`, and `bun run db:migrate:prod`
reads `.env.prod`. Each applied file is recorded with its checksum in
`schema_migrations`, so a second run changes nothing and an edited migration is
refused. Add a schema change as a new numbered file.

`src/server/store.ts` is the one interface the shell uses. `createTursoStore`
talks to Turso, `createMemoryStore` serves unit tests, and `openStore()` picks
Turso when both variables are set and the memory store otherwise. Main is the
latest promotion. The shared cases in `tests/server/store_cases.ts` run against
both stores; the Turso run is skipped without credentials and needs a scratch
database, because the cases leave rows behind.

## Owner CLI

`bun run od <command>` manages labels and main on a shell through `/api/v1`.
It talks to `http://localhost:8000` by default, to another shell with
`--base-url`, and to `https://od.joshhale.me` with `--prod`.

```sh
bun run od label set <name> <branch|sha>   # a branch label follows the branch
bun run od label rename <old> <new>
bun run od label rm <name>
bun run od labels
bun run od promote <label|branch|sha> [--note "why"]   # saves the resolved commit
bun run od promotions
bun run od status                          # main, labels, live sessions
```

Every command has `--help`. Reads are public. Writes need `OD_OWNER_TOKEN`: set
the same value in the shell's environment (the shell keeps only its SHA-256
hash) and in `.env` for the CLI, or in `.env.prod` for `--prod`. A shell without
`OD_OWNER_TOKEN` answers every write with 403, and a wrong or missing token
gets 401.

## Deploy

The Vercel project `opendwarf` runs the shell on Bun. Only shell changes
need a deployment. Client pushes remain available through
`https://od.joshhale.me/b/<branch|sha>`. Git auto-deployments are disabled in
`vercel.json`, and the root still serves the commit selected with
`bun run od promote ... --prod`.

```sh
npx vercel deploy --environment preview
bun run deploy --dry-run
bun run deploy --note "why"
```

The Vercel Function in `api/shell.ts` serves the shell HTTP routes. It requires
Turso and Xirsys. The local Bun server still hosts a relay so Playwright can
test multiplayer without external credentials.

Set `TURSO_DB_URL` and `TURSO_DB_TOKEN` to `od-prod` in Vercel Production.
Set `OD_OWNER_TOKEN` and the three `XIRSYS_*` and four `R2_*` variables there.
`GITHUB_TOKEN` is optional and raises the branch lookup rate limit. Use a
separate Turso database and Xirsys channel in Preview. Environment files stay
local.

The release command requires a clean tree. It checks the production Turso
migration ledger using the credentials in `.env.prod`. Apply any pending migrations with
`bun run db:migrate:prod`. The command records the commit and Vercel deployment
ID in the existing shell history after a successful deploy. Old Deno Deploy
records remain readable. Run `bun run smoke` after deployment and use
`SMOKE_BASE` to target a preview.

The shell also serves `/media/<key>` and each build's `sw.js` loader. See
[media](media.md).
