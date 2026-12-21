# PROD4ME — The For You feed, Phase 1 diagnosis

Site: `http://localhost:3100` (local dev worktree) · 20 December 2026 · six personas across
Chromium, Firefox and WebKit:

| persona | engine / device | role in this run |
|---|---|---|
| `nadia` | Chromium / Desktop Chrome | new trap fan (verified artist, signup genre trap) |
| `ines` | Firefox / Desktop Firefox | drill fan changing taste mid-session |
| `tom` | WebKit / iPhone SE | fast skipper (verified artist, no genres) |
| `paul` | WebKit / Desktop Safari, dark, keyboard only | guest |
| `amelie` | Chromium / Pixel 7, dark | fresh unverified signup |
| `arjun` | Chromium / Galaxy S24 | producer viewing their own beat |

Previous round-2 report kept as `REPORT-round2.md`; round-1 as `REPORT-round1.md`.

## Setup / safety

- `DATABASE_URL` is local Postgres (`localhost:5433/prod4me`). Stripe keys in `.env.local` are
  `sk_test_…` / `pk_test_…`. The R2 variables in `.env.local` pointed at production
  (`media.prod4me.com`, `prod4me-private/public`), so per instruction the app was pointed at the
  locally available MinIO image instead: container `prod4me-minio` on `localhost:9000`, buckets
  `prod4me-private` and `prod4me-public`, public URL `http://localhost:9000/prod4me-public`.
  No production bucket or Stripe object was touched.
- Seeded with `node --env-file=.env scripts/seed-dev-dump.ts --clean`, then
  `--beats 500 --producers 20 --artists 30 --seed 42`. Result: 500 beats, 20 producers, 30
  artists, 1244 seeded events. Tag counts: **trap 162, drill 166** (both ≥60).
- Verified-artist test accounts for personas were created in the local database only. One fresh
  unverified signup was driven through `/signup` with a made-up `@example.com` address.
- Added `## The For You feed` to `web-agent-testers/brief.md`.
- Playwright + DB cross-check harness: `web-agent-testers/diagnostics/for-you-diagnostics.mjs`;
  raw results with beat ids, timestamps and event rows: `web-agent-testers/diagnostics/results.json`.
  It records browser `/api/events` requests and queries `EngagementEvent` rows for the same user.
- **No ranking code, constants, or database schema was changed.** No fix was implemented.
- New traces/specs: 20 personas paths saved by `wat`; `wat compile --check` reports **40 test(s)
  match their trace** (20 previous + 20 new). Local audio caveat: pre-existing `rec-*` beats from
  an older seed remained in the DB and their `fixture.wav` is not in the local MinIO bucket; ines
  saw the expected "Preview unavailable" plus a 404 for those, unrelated to feed ranking.

## Pass / fail table

Evidence abbreviations: `results.json` = the diagnostic harness above; `runs/<persona>/report.md`
= tester report; `runs/<persona>/NNN.png` = tester screenshot.

### Signals

| Statement | Result | Evidence |
|---|---|---|
| Moving past a beat in under 3 s records one SKIP and no STREAM. | **PASS** | Diagnosed beat `Paper Requiem #85` (`cmxwk7ouq005ftf5o1rwal22h`) moved past at ~750 ms: browser POST `/api/events` `{type:"SKIP"}` ×1, DB user `diag_signals` rows for beat = `SKIP:1`, `STREAM:0`. `results.json sections.signals.skip_under_3s`. |
| Staying on a beat 3 s or more records exactly one STREAM for that view. | **PASS** | Beat `Savage Motion #23` (`cmxwk7mzy001ztf5olyippfvg`) stayed 3.7 s: network `STREAM:1`, DB `STREAM:1` (no SKIP). `results.json sections.signals.stream_after_3s`. |
| Hearing half a beat records one PLAY_50, and to the end one PLAY_COMPLETE, once per view. | **PASS** | 12 s beat `Velvet Requiem #469` (`cmxwk80wa00qrtf5osj4cchjj`): network `STREAM:1, PLAY_50:1, PLAY_COMPLETE:1`; DB rows `STREAM`, `PLAY_50`, `PLAY_COMPLETE` ×1 each. `results.json sections.signals.play_half_complete_loop`. |
| Letting a beat loop a second time records nothing new today. (Expected gap.) | **CONFIRMED GAP** | Same 12 s beat wrapped to 0:00 (`sawSecondLoop:true`); after waiting a full second loop, new browser POSTs = **0**, DB row counts unchanged; `replayEventSeen:false`; no `REPLAY` in enum/constants. Nadia also saw audio visibly loop at 12 s with no replay control. `results.json`; `runs/nadia/report.md`. |
| Like, save, share, comment, follow and tag tap each record exactly one event. | **PASS (follow caveat)** | On beat `cmxwk7usj00g3tf5oqfz82lcs`: network `/api/events` `LIKE:1, SAVE:1, SHARE:1, COMMENT:1, TAG_TAP:1`; DB `LIKE:1, SAVE:1, SHARE:1, COMMENT:1, TAG_TAP:1, FOLLOW_PRODUCER:1`. **Follow does not POST `/api/events`**: `POST /api/follows/<producerId>` creates its one `FOLLOW_PRODUCER` row server-side in `lib/follows.ts` (observed in DB; network saw 0 `/api/events` for follow). Notes: tag-tapping a beat in under 3 s also produced one `SKIP` when the view changed to tag mode. `results.json sections.signals.interactions`; nadia signals `runs/nadia/056.png`. |
| A producer viewing their own beat records nothing. | **FAIL** | Producer `dev-producer-10` viewing own beat `Chrome Circuit #10` (`cmxwk7mkk0019tf5os8vjx0nm`) for 3.3 s then acting: browser POSTs on own beat **6** and DB rows **6** — `LIKE:1, SAVE:1, SHARE:1, COMMENT:1, PLAY_50:1, TAG_TAP:1`. Own-beat STREAM was suppressed (client timer) and Follow was hidden (0 buttons), but all other events are stored. Arjun (seeded producer) reproduced actions on own beat; UI counts reacted. `results.json sections.producer_own_beat`; `runs/arjun/report.md` (`033–040`, `043–049`, `051`). |
| A guest records nothing and sees no errors. | **PARTIAL / FAIL on errors** | Records nothing: **PASS** — guest landing `/explore` made 0 `/api/events` requests, total `EngagementEvent` count 1596 → 1596 (delta 0) in Chromium; no page/console errors in Chromium. Sees no errors: **FAIL in WebKit** — paul (Desktop Safari) and tom (WebKit) saw CSP console errors (`Refused to apply a stylesheet … style-src`) on `/explore`, `/login`, `/signup`, `/` throughout; paul also could not see visible page error banner. `results.json sections.guest`; `runs/paul/report.md` (`001`, `008`, CSP list), `runs/tom/report.md` (`091`). |

### First page for a new user

| Statement | Result | Evidence |
|---|---|---|
| A new artist who picked trap at signup sees at least 6 trap beats among the first 10. | **PASS** | Fresh verified trap account had `coldStart:true`; **9/10** first-page beats contained `#trap` (list in `results.json sections.first_page_trap`). Nadia (trap account) independently counted **8/10** first 10 via the UI and recorded the full table; `runs/nadia/report.md`; trace `nadia-first-page.trace.json`. |

### Adapting within a session

| Statement | Result | Evidence |
|---|---|---|
| An artist completes 3 drill beats and skips 3 non-drill beats. The next page has more drill beats than the page before. | **FAIL in real persona session; PASS in isolated controlled event test** | `ines` (drill signup account) traversed 50 beats / 5 pages: drill per page **8/10 → 8/10 → 8/10 → 0/10 → 2/10**; never more than page 1, first drop at page 4 after 30 beats. Screenshots `runs/ines/112.png`, `138.png`, `149.png`, `158.png`, `168.png`; `runs/ines/report.md`. Controlled test (trap-interest cold artist: 3 drill `PLAY_COMPLETE` + 3 non-drill `SKIP`, each verified in network + DB) did show adaptation: page 1 **3/10 drill / 8/10 trap** → next page **8/10 drill / 0/10 trap**. `results.json sections.adaptation`. |
| Measure how many beats it takes before the feed reflects this, and whether the next page loaded before the taste vector finished updating. | **Measured** | Cold-start gate `COLD_START_MIN_EVENTS = 5` non-zero events: `tasteVector` became non-null after event 1, but `coldStart` stayed `true` through events 1–4 and ranked feed drill count stayed 0/10; on the **5th non-zero event** (3 completes + 2 skips) `coldStart` flipped `false` and the page became **8/10 drill** immediately and settled; 6th stayed 8/10; page 2 after all 6 was 8/10 drill. So visible adaptation needed **5 beat events**, across the first page→next page boundary. Race: in 4 concurrent `POST /api/events` + `GET /api/feed` trials, DB vector changed **16–22 ms** after event response while feed response came **88–119 ms** after event response; feed finished before vector in **0/4** trials (`anyTrialFeedBeforeVectorUpdate:false`). No race reproduced on localhost; prefetched pages loaded before a strong signal still cannot reflect it. `results.json sections.adaptation`, `sections.race`. |
| Skipped beats do not come back within the session or 7 days. | **PASS** | Two skipped page-1 beats: absent from next 4 pages in the same cursor session (`[]`), absent from fresh page 1 and 2, and absent after backdating their SKIP rows to 6 days ago; backdating to 8 days ago made both reappear on page 1 (confirms 7-day boundary). Ines likewise saw no skipped beat return across 50 beats. `results.json sections.skip_exclusion`; `runs/ines/report.md`. |
| No beat appears twice across 5 pages in one session. | **PASS** | Diagnostic 5 sequential pages: 5 × 10 beats, **50 total / 50 unique**, duplicates `[]`. Ines: 50/50 unique beat titles across 5 pages. `results.json sections.pages`; `runs/ines/report.md`. |
| No producer has more than 2 beats on a page while other producers' beats are available. | **FAIL** | Diagnostic page 2 had **3 beats from `dev_producer_19`** (`cmxwk7m37000itf5oknhmjf61`) while **22 producers** had eligible beats; max per page was 3. Ines's refreshed first page had **3 × dev_producer_13** (positions 1, 2, 10) with many other producers available; screenshots `runs/ines/190.png`, `191.png`, `199.png`. Cause visible in code: `diversify` caps the 8 ranked slots at 2, then `exploreBeats` appends up to 2 uncapped slots; refresh weighted sampling also feeds explore. `results.json sections.pages.producerCounts`; `runs/ines/report.md`. |

### Feed basics

| Statement | Result | Evidence |
|---|---|---|
| Tapping a tag shows only beats with that tag. | **PASS** | Diagnostic `#trap` tap POSTed `TAG_TAP:1`, requested `/api/feed?tag=trap`, returned 10 beats and **every beat** had `trap`; `#trap` chip + Back button visible (`tagHeaderVisible:true`). Nadia 5/5 `#trap`, ines 10/10 `#trap`, tom 9/9 `#drill`. `results.json sections.signals.interactions.tagTap`; `runs/nadia/report.md`, `runs/ines/report.md`, `runs/tom/report.md`. |
| Refresh gives a different first page that still matches the user's taste. | **PASS for trap; FAIL / weak for drill tester** | Trap diagnostic: `Refresh feed` → `GET /api/feed?cursor=…&refresh=1`, status 200, different set and different first beat, **9/10 `#trap`**; nadia saw different first beat still trap/taste. Ines (drill session): refreshed first page was different but only **1/10 `#drill`** (5/10 `#trap`+1 `rec-trap`), plus 3 `dev_producer_13` beats; the app includes the current session cursor on refresh, so it samples the remaining pool rather than re-ranking from the top. `results.json sections.first_page_trap.refresh`, `sections.pages`; `runs/nadia/report.md`, `runs/ines/report.md` (`190`, `191`, `199`). |
| The Following tab is newest first, from followed producers only. | **FAIL in UI (server API PASS)** | Followed 2 producers via `POST /api/follows/…` (trap account + nadia UI) → `GET /api/feed?mode=following` returned 10 beats, **only followed producers**, `createdAt` descending (newest 00:51:52.512Z → oldest 00:51:48.804Z) — server endpoint is correct. But the **Following tab renders empty** ("No new beats from people you follow yet"): `uiTitle:null` after clicking the tab; nadia recorded `wat bug hidden "No new beats from people you follow yet"` after following two producers. Cause in `components/app/app-shell.tsx`: `switchFeedMode` calls `loadFeed(..., 'following')` whose async `applySession` compares against the stale closure `feedMode` (`'foryou'`), writing results into `sessionsRef.current.following` instead of `feedBeats`. `results.json sections.following`; `runs/nadia/report.md` (`069`, `070`, `074`); trace `nadia-feed-basics.trace.json`. |
| The feed is never blank while eligible beats exist. | **FAIL transient UI (API PASS)** | API pages were 10/10 non-empty across 5 pages and guest `/explore` was populated. But signed-in cold loads repeatedly showed the empty state **"No beats yet — Producers haven't uploaded any beats yet"** for seconds before switching to "Loading your feed…" and beats despite 500+ eligible beats: nadia `034.png`, `045.png`; tom `052–054.png`, `070.png`, `090.png`, `094.png`; deep-link arjun showed "No beats yet" then briefly wrong beat before own beat (`033`, `034`, `043`). `results.json sections.pages`, `sections.guest`; tester reports. |
| Scrolling to the next page never waits more than 1 second on localhost. | **PASS** | Diagnostic 5 sequential cursor requests: server response times **409, 282, 228, 234, 285 ms** (max **409 ms**). In the UI, clicking through to the prefetch edge issued cursor fetch in **142 ms** and next page was loaded **225 ms** after the click that triggered it; 20 beats loaded. `results.json sections.pages.uiScroll`. |

## How many beats/pages adaptation takes

- **Cold-start artist (controlled exact signals):** page 1 (trap interest) had 3/10 drill, 8/10
  trap. After 3 drill `PLAY_COMPLETE` (+2 each) and 3 non-drill `SKIP` (−2 each):
  - events 1–4: `tasteVector` non-null from event 1, but `coldStart` still true → ranked page
    showed 0/10 drill;
  - event **5** (3 completes + 2 skips): `coldStart` false → page **8/10 drill**;
  - event 6: still **8/10 drill**;
  - next page using the pre-action cursor: **8/10 drill** vs 3/10 before → statement passes in
    isolation. **Takes 5 non-zero beat events to cross the cold-start gate**; next page reflects
    after the 5th.
- **Real drill persona (`ines`):** 50 beats / 5 pages: **8/10 → 8/10 → 8/10 → 0/10 → 2/10**.
  First change at beat 31 / page 4, never more drill than page 1; page 1 was already at the
  8-ranked-slot ceiling because 2 explore slots are non-drill. Passing drill beats quickly also
  recorded SKIPs on drill, and the dense navigation/timing noise further diluted the signal.
- **Race:** 4/4 controlled concurrent trials had `tasteVector` update before the feed response
  (vector 16–22 ms vs feed 88–119 ms after event response). No "next page loaded before vector
  finished" reproduced on localhost. Still, `void rebuildUserVector` is unawaited, and any page
  prefetched before a strong signal is not re-ranked after it.

## Gaps found (including all suspected ones)

1. **Replays not tracked (confirmed).** 12 s beat looped a second full time: 0 new `/api/events`
   POSTs, DB rows unchanged; no `REPLAY` event type/weight. Client `firedPlay50` /
   `firedPlayComplete` refs stay true per view and `<audio loop>` emits no second completion.
   Files: `components/app/feed.tsx`, `lib/recommendations/constants.ts`, `prisma/schema.prisma`.
2. **No "Not interested" option (confirmed).** All six personas found no beat menu/kebab and no
   "Not interested" control on desktop or mobile; only Like/Comment/Save/Share/Follow/tag/sound.
   Recorded as bug checks by nadia, ines, tom, amelie (`ines-foryou-not-interested-gap.spec.ts`,
   `amelie-foryou-browse.spec.ts`). Files: `components/app/feed.tsx`,
   `components/app/app-shell.tsx`.
3. **STREAM weight 0 hides 3–50% listening (confirmed).** Five `STREAM` events for 12 s beats left
   `tasteVector` NULL and `coldStart:true`; DB `STREAM:5` only. `SKIP` only fires under 3 s;
   `PLAY_50` fires at half; the 3 s–half window produces weight-0 `STREAM`, which by hard rule
   must stay a display count. Files: `lib/recommendations/constants.ts` (`STREAM: 0`),
   `components/app/feed.tsx`, `lib/recommendations/vectors.ts`.
4. **`async rebuildUserVector` racing next page fetch — NOT reproduced locally.** Four concurrent
   trials: vector changed 16, 22, 19, 16 ms after event response; feed response 119, 101, 107,
   88 ms after event response; feed never finished before vector (0/4). Adaptation steps 5/6
   immediate vs settled both 8/10 drill, cold false/false. The code is still fire-and-forget
   (`app/api/events/route.ts`), and prefetched pages loaded before a strong signal are stale;
   treat as hardening/architecture risk, not a currently reproducible failure.
5. **Unverified users' events rejected — NOT observed; events ARE recorded.** Fresh unverified
   signup (`emailVerifiedAt = null`) browsed For You; browser POSTed `STREAM`, `SKIP`, `LIKE`
   to `/api/events` → all **200**, DB stored `STREAM:1, SKIP:1, LIKE:1` for that user;
   `listeningRecorded:true`. `requireVerifiedUser` only requires a session (verification is
   enforced in strict purchase/studio routes). So the suspected gap is false for listening today.
   `results.json sections.unverified`; `runs/amelie/report.md`.
6. **Producer viewing own beat records events (new).** Own beat produced 6 network POSTs and 6
   DB rows (`LIKE`, `SAVE`, `SHARE`, `COMMENT`, `PLAY_50`, `TAG_TAP`); only STREAM is suppressed
   client-side and Follow hidden. Server only special-cases own-beat `STREAM` for writing; all
   other event types are stored (and rebuild the producer's taste vector). `results.json
   sections.producer_own_beat`.
7. **Producer cap >2 broken by explore slots / refresh (new).** Diagnostic page 2 had 3 beats
   from `dev_producer_19`; ines refreshed page had 3 from `dev_producer_13`; 22 eligible producers
   existed. `diversify` caps only the ranked selection, then `exploreBeats` appends random slots
   without checking producer counts; refresh uses weighted sampling + the same uncapped explore
   append. Files: `lib/recommendations/feed.ts`, `lib/recommendations/diversify.ts`.
8. **Following tab UI empty despite followed producers (new).** Server endpoint returns correct
   newest-first followed-only page; clicking Following renders empty because `switchFeedMode`
   → `loadFeed` async applySession compares `feed === feedMode` against stale closure `'foryou'`,
   so results land in `sessionsRef.current.following` instead of state. Nadia saw empty tab twice;
   diagnostic `uiTitle:null`. Files: `components/app/app-shell.tsx`.
9. **Transient "No beats yet" empty state / deep-link wrong-beat flash (new).** Signed-in cold
   loads show "No beats yet / Producers haven't uploaded any beats yet" for seconds while 500+
   beats exist, then loading, then beats; deep-link `/?open=beat&id=…` shows empty/wrong beat
   before settling. Screenshots above. Likely initial `feedBeats=[]` rendered as empty before
   feed loading / deep-link placement settles. Files: `app/page.tsx`,
   `components/app/app-shell.tsx` (state/loading gate), possibly `components/app/feed.tsx`.
10. **Follow signal is not on `/api/events` (two-way check mismatch).** DB has exactly one
    `FOLLOW_PRODUCER` event, but it is written inside `lib/follows.ts` on the producer's latest
    beat, so browser `/api/events` sees zero for follow; audit/analytics splitting by `/api/events`
    will miss follows. Not a duplicate bug, but a mismatch to decide on. Also following twice is
    idempotent (no second event), and unfollow deletes the signal.
11. **Tag tap / fast filter change adds SKIP to same beat (observation).** Tapping a tag after
    <3 s on the current beat records `TAG_TAP` and also `SKIP` for that beat when the feed view
    changes; likewise refresh/deep-link navigation under 3 s can add SKIP. This mixes positive
    intent with a negative skip signal. Files: `components/app/feed.tsx`,
    `components/app/app-shell.tsx`.
12. **Cold-start gate + refresh cursor shape adaptation (observation).** A cold user needs 5
    non-zero events before any completed drill/skip behavior changes ranking; refresh includes
    the current session cursor, so "refresh" is effectively sampling the remaining pool rather
    than re-ranking top candidates (contributed to ines's 1/10 drill refreshed page).
13. **Secondary UI/accessibility defects found by personas (not ranking):** comment submit
    button has no accessible name (arjun `046.png`, nadia `053.png`); mobile overlaps on iPhone
    SE/Pixel 7 (Refresh over producer/sound, title under heart, bottom nav over price/MAKE OFFER,
    verify card over CTA, payment message over waveform; tom `091/092.png`, amelie `027/033/036.png`);
    seek slider 15.9×40 px (tom `093.png`); keyboard focus lost after Next/Previous/filter clear
    and Tab skips Log in/Sign up/title/price/license links (paul `010/015/027/047/053/057/062.png`);
    login hydration console error (nadia `027.png`, ines `103.png`); signed-in `/explore` still
    shows Log in/Sign up (amelie `042/043.png`).

## Ranked proposed fixes (no edits made yet)

Requested candidates, ranked by value/risk for the TikTok/YouTube goal:

| Rank | Fix | Why / approach | Risk | Files touched |
|---|---|---|---|---|
| 1 | **Listen-time signal (candidate 2)** | Highest-value gap: 3–50% listening is invisible today because STREAM must stay weight 0. Add one played-partial event with `metadata.listenPct` bucketed at thresholds (or an explicit `LISTEN` event type, once per view) and give it a small positive weight; keep `STREAM` weight 0, `PLAY_50`/`PLAY_COMPLETE` semantics and existing signals unchanged. No new table. | Medium: enum migration / event validation / dedupe-once-per-view; keep payoff smaller than PLAY_50/COMPLETE; regression eval + signal statements must still pass. | `prisma/schema.prisma` + migration (if new enum value), `lib/recommendations/constants.ts`, `components/app/feed.tsx`, `app/api/events/route.ts`, tests (`scripts/scoring.test.ts`, `scripts/feed.test.ts`, event/signal tests). |
| 2 | **REPLAY on loop (candidate 1)** | Confirmed zero signal on second loop; loop-heavy listeners are invisible. Detect audio wrap in `handleAudioTimeUpdate` and emit one `REPLAY` per loop/view with positive weight (cap/dedupe to prevent abuse); keep PLAY_COMPLETE once per view. | Low–Medium: enum migration; avoid double counting loop with PLAY_50/COMPLETE; verify second loop now records REPLAY and old per-view counts stay intact. | `prisma/schema.prisma` + migration, `lib/recommendations/constants.ts`, `components/app/feed.tsx`, `app/api/events/route.ts` (dedupe if needed), tests. |
| 3 | **"Not interested" in beat menu (candidate 3)** | No explicit negative control today. Add a beat overflow menu with "Not interested", record one strong negative event (e.g. fixed weight < SKIP magnitude target, in `constants.ts`), hide that beat immediately, and let its negative vector/producer affinity reduce that producer/tags for this user (respecting exclusions and clamp floor). | Medium–High: UI menu accessibility/mobile layout; negative weight tuning; avoid suppressing whole catalog; decide hide duration vs permanent (7-day event exclusion already exists); paired eval recall/exposure. | `components/app/feed.tsx`, `components/app/app-shell.tsx`, `lib/recommendations/constants.ts`, `prisma/schema.prisma` + migration, `lib/recommendations/vectors.ts`/`scoring.ts`/`feed.ts`, `app/api/events/route.ts`, tests. |
| 4 | **Await/sequence vector rebuild or re-rank prefetched beats (candidate 4)** | Race not reproduced locally (vector 16–22 ms vs feed 88–119 ms), but fire-and-forget can race under load and prefetched pages stay stale after strong signals. Cheapest: `await rebuildUserVector` inside try/catch before `/api/events` (and follow/unfollow) response; client is non-blocking so UI impact is small. Re-ranking prefetched not-yet-shown beats is a larger client/server change. | Low–Medium for await (adds one DB rebuild query to response latency; errors must not fail event); Medium for re-rank prefetch. Geometry/constants unchanged. | `app/api/events/route.ts`, `lib/follows.ts`, optionally `components/app/app-shell.tsx` (refresh/refetch prefetched tail after strong events), tests. |

Additional fixes for statements that failed (recommend scheduling with/after candidate ranking):

| Priority | Fix | Risk | Files touched |
|---|---|---|---|
| A | **Cap producers across explore/refresh too** — ensure full page (8 ranked + 2 explore/top-up) has ≤2 per producer while other eligible producers exist, relaxing only when pool cannot fill page. Directly fixes failing producer-cap statement. | Very low: pure selection change, keep deterministic/random rules, test page-level cap. | `lib/recommendations/feed.ts`, `lib/recommendations/diversify.ts`, `scripts/feed.test.ts`. |
| B | **Suppress own-beat EngagementEvents** — on own beat skip all client tracking (like/save/share/comment/play_50/complete/tag/skip) and make `/api/events` ignore/reject own-beat rows for every type (not just STREAM), keeping UI preview working. Directly fixes producer statement and stops own-beat taste pollution. | Low–Medium: preview stats expectations; client + server both enforce; don't break producer viewing another producer's beat. | `components/app/feed.tsx`, `components/app/app-shell.tsx`, `app/api/events/route.ts`, tests. |
| C | **Fix Following tab state** — make `loadFeed`/`switchFeedMode` apply results using the requested mode (not stale `feedMode` closure) so tab shows newest-first followed-only beats returned by existing endpoint. | Low: UI state closure fix; verify For You/Following switching preserves separate sessions. | `components/app/app-shell.tsx`, `scripts/deep-link.test.ts`/feed UI tests. |
| D | **Loading/empty state + deep-link placeholder** — render loading state (never "No beats yet") while initial feed/deep-link resolves; keep deep-linked beat stable once shown. Fixes "never blank while eligible" UI failure. | Low–Medium: SSR/client hydration and deep-link ordering tests. | `app/page.tsx`, `components/app/app-shell.tsx`, maybe `components/app/feed.tsx`/`guest-explore.tsx`. |
| E | **Align refresh semantics** — decide whether Refresh should start from ranked top (different via random weighted draw) rather than append current cursor; if keeping cursor, ensure taste match/explore caps. Helps drill refresh taste failure. | Medium: changes deliberate cursor behavior; evaluate recall/echo/duplicates. | `components/app/app-shell.tsx`, `lib/recommendations/feed.ts`, `scripts/feed.test.ts`. |
| F | **Minor UX/a11y pass** — name comment send button, mobile overlap spacing (iPhone SE/Pixel 7), focus retention after Next/Prev/filter clear, CSP dev report, signed-in `/explore` header. | Low per item; separate commits from ranking. | `components/app/modals.tsx`, `feed.tsx`, `app-shell.tsx`, `globals.css`, `next.config.mjs`/proxy CSP. |

## Persona evidence / saved paths

- `runs/nadia/report.md` — first page 8/10 trap; signals UI counts; refresh; tag filter; Following
  tab empty bug. Tests: `nadia-sign-in`, `nadia-first-page`, `nadia-signals`, `nadia-feed-basics`.
- `runs/ines/report.md` — 5-page drill session never increased (8→8→8→0→2/10); refresh 3×
  producer + 1/10 drill; no Not interested; tag/refresh/50 unique. Tests: `ines-sign-in`,
  `ines-foryou-adapt-session`, `ines-foryou-tag-refresh`, `ines-foryou-not-interested-gap`.
- `runs/tom/report.md` — fast skipping; refresh/tag basics; "No beats yet" cold-load flash;
  iPhone SE overlaps; slider 15.9×40; no beat menu; CSP errors. Tests: `tom-sign-in`,
  `tom-fast-skip`, `tom-feed-basics`, `tom-beat-menu-layout`.
- `runs/paul/report.md` — guest `/explore`, audio/Prev/Next/tag work; no events via diagnostic;
  keyboard focus/link issues; CSP errors; no Not interested. Tests: `paul-guest-keyboard-browse`,
  `paul-guest-actions-and-audio`, `paul-guest-keyboard-header-filter`.
- `runs/amelie/report.md` — fresh unverified signup steps, verify-pending, browse; unverified
  listening accepted (network/DB); mobile overlaps; signed-in `/explore` Log in bug; no Not
  interested. Tests: `amelie-signup`, `amelie-foryou-browse`, `amelie-signin-explore-header`.
- `runs/arjun/report.md` — producer own-beat deep link loads/plays; own-beat events before fix
  confirmed in DB/network; comment send unnamed; deep-link empty/wrong flash. Tests:
  `arjun-sign-in`, `arjun-own-beat`.
- `diagnostics/results.json` + `diagnostics/for-you-diagnostics.mjs` — full two-way signal/DB
  evidence, adaptation table, race trials, pages/cap/exclusion/following/guest/unverified/
  producer checks.

## Status

Phase 1 complete. Stopped. No ranking code, constants, or schema changed; awaiting approval of
specific fixes before Phase 2.
