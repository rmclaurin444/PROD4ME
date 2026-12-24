# Stream counting + engagement integrity round

Date: 2026-12-24. Tester: `tom` (iPhone SE, WebKit) against local `:3101`
(clean build). First pass at `:3100` is preserved in
`web-agent-testers/runs/tom/report-before-fix.md`; retest is
`web-agent-testers/runs/tom/report.md`.

## Bugs found

1. **Stale stream counts in the UI after reload.** Home-feed STREAM events
   were stored in the DB and bumped `Beat.streams` (e.g. Neon Bloom #159 1→2),
   but reload restored a 30-minute `sessionStorage` feed snapshot with the old
   counters, so the app still showed `1`.
2. **Non-atomic event dedupe inflated counters.** Six parallel STREAM requests
   for one user/beat created 3 rows and `streams +3`; six parallel LIKE
   requests created 3 rows and `likes +3`.
3. **Explore counted nothing for signed-in users** and Like/Save on `/explore`
   redirected them to `/login?callbackUrl=%2Fexplore`.
4. **Streams could count without audio playing.** Visibility alone started the
   3-second timer, including paused, failed, or unavailable previews.

## Decisions (one grilling round)

- Q1 Yes: atomic server-side dedupe for all event types.
- Q2 Yes: restored feed sessions re-sync authoritative counters; restored
  For You order is scrambled (Following stays chronological). Start at top.
- Q3 Option A: signed-in `/explore` redirects to `/`; guests stay read-only.
- Q4 Yes: fix and run the counter backfill.
- Q5 Active playback required: muted autoplay counts; paused/failed/unavailable
  audio does not; 10-minute per-user/beat stream window remains.

## Fixes

- `app/api/events/route.ts`: per-(user, beat, type) Postgres advisory lock inside
  one transaction wraps dedupe check + insert + counter bump (and DELETE
  unlike/unsave). Duplicate LIKE/SAVE/NOT_INTERESTED/STREAM requests return
  `duplicate: true` and never create rows or move counters twice.
- `app/api/beats/counters/route.ts`: authenticated authoritative counter lookup
  for restored feed beats (public or own).
- `components/app/app-shell.tsx`: restored For You session is shuffled from the
  top and its beats' counters are refreshed from `/api/beats/counters`; STREAM
  clock now accumulates only while the card is visible AND its audio is
  actively playing, with timer cancellation on pause/hide/unmount.
- `components/app/feed.tsx`: reports real `<audio>` playback state via
  play/playing/pause/emptied/error events to the shell.
- `app/explore/page.tsx`: signed-in visitors redirect to `/`.
- `scripts/backfill-beat-counters.ts`: rolling 10-minute stream dedupe (matches
  forward API), comments/shares count stored events (matches forward counters),
  unique likes/saves. Local repair run: checked 576 beats; final second pass
  reported 0 updated.

## Verification

- `web-agent-testers/diagnostics/stream-concurrency-probe.mjs`: 6 parallel
  STREAM → `streamsDelta 1`, 1 row, 5 `duplicate`; 6 parallel LIKE →
  `likesDelta 1`, 1 row, 5 `duplicate` (was 3/3 before fix).
- `web-agent-testers/diagnostics/stream-ui-verify.mjs`:
  active playback increments once; reload shows updated counter and scrambled
  order; paused audio creates no stream; signed-in `/explore` redirects home.
- Tester `tom` retest: Static Dust #291 66→67 after active play + reload; repeat
  play and next/back stayed 67 (no inflation); paused fresh beats Broken Anthem
  #411 and Ghost Storm #201 stayed 0 after 6s visible paused and reload; Like
  and Save on Lucid Sermon #29 persisted 0→1→0 across reloads.
- `node node_modules/typescript/bin/tsc --noEmit` passed; Vitest 13 files /
  68 tests passed.
