# Media and offline

Large assets, including music and sound samples, live in the Cloudflare R2 bucket
`opendwarf`, not in git. The shell hands out links to them and loads each
build's service worker. Everything else is in the bucket or the client, so new
content never needs a shell deploy. The design is in
[ADR 0007](../decisions.md#media-delivery-0007).

## Routes

- `GET|HEAD /media/<key>` with `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
  `R2_ENDPOINT` and `R2_BUCKET` all set: a `302` to a SigV4 presigned `GET` URL
  for the key (`src/server/r2.ts`), valid for 3600 s, with
  `Cache-Control: private, max-age=300`: a browser may keep the redirect, but
  the hosting edge cache must not, because a cached `location` came back cut
  off after `X-Amz-Date`. The URL is path style
  (`<R2_ENDPOINT>/<R2_BUCKET>/<key>`), region `auto`, service `s3`, payload
  `UNSIGNED-PAYLOAD`, and `host` is the only signed header. The query string of
  the request (such as `?v=<hash>`) is not part of the key. The shell does not
  check that the object exists; a missing key is the bucket's own `404`. The
  shell never logs a key or a signed URL.
- Without all four variables: the same path serves the file from `OD_MEDIA_DIR`
  (default `media/`) with `Range` support, so dev and e2e need no bucket.
- A key is 1 to 512 characters of path segments made of letters, digits, space
  and `._()~-`; no segment starts with `.`. Anything else is a `404`.
- `GET /sw.js` (main) and `GET /b/<name>/sw.js` (any build): the service worker
  loader, `text/javascript` with `Cache-Control: no-cache`. The body is
  `importScripts("<jsDelivr base of the commit>js/sw-main.js"); // build <sha>`,
  so a new commit installs a new worker. An unknown build, or main before the
  first promotion, is a `404`. The local build (`OD_LOCAL_BUILD=1`) imports
  `/js/sw-main.js`.

## The `media/` folder

`media/` mirrors the bucket. `media/index/*.json` is tracked in git; everything
else in it is git-ignored. Indexes are named with their schema version, such as
`index/music.v1.json`.

### Local development

`bun run dev` downloads missing sound effects listed in the local
`media/index/sfx.v1.json` from the public game server. It checks each download
against the index hash before saving it. Existing files stay in place, including
local edits. The server still starts if samples are unavailable.

Run `bun run media:pull-sfx` to retry without starting the server. The pull
needs no R2 keys and skips music. Set `OD_MEDIA_DIR` to use a different media
folder and skip the pull.

## Add content without a deploy

1. Put the files in `media/` (`bun run media convert <folder>` turns mp3s into
   64 kbps Opus in `media/music/`).
2. Add or edit entries in `media/index/<name>.v1.json`, then run
   `bun run media hash` to fill the hashes.
3. Run `bun run media upload`. It sends changed files to the bucket (R2 keys
   in `.env`).

A breaking index change is a new file name (`music.v2.json`); old builds keep
reading v1.

## Shell variables

The four `R2_*` variables above are set in Vercel. Without them the
production shell serves from its own (empty) `media/` folder, so `/media/...`
answers `404`. `bun run smoke` checks `/media/index/music.v1.json`: it follows
the redirect and expects `200` and JSON with a `tracks` array.

The bucket allows `GET` and `HEAD` from the production game domains and from
`https://opendwarf-*-legoguy32109s-projects.vercel.app`. The preview rule
allows the `Range` header so browsers can read partial audio files.
