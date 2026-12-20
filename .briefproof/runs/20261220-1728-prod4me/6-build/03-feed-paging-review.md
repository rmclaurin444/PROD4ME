# T03 review (round 1): Feed fallback reachable and paged

The reviewer read the diff, spec §3, the plan, interfaces.md and the client paging code in components/app/app-shell.tsx. No tests run.

BLOCKING:
- `fallbackPage` last-resort branch (`unownedCount === 0` → `baseWhere = { exclusiveSold: false }`) serves the user's own beats when they own every unsold beat. Spec §3 says that case stays `{ beats: [], nextCursor: null }` and own beats stay out. Old code had the branch but it was unreachable behind the early return. Fix: drop the count query and branch; always `{ producerId: { not: userId }, exclusiveSold: false, id: { notIn: seen } }`. Add a test: viewer whose only unsold beats are their own gets `beats: []`, `nextCursor: null`.

LATER (summary):
- Client reaches the fallback mid-session only via "Refresh feed" on the caught-up card; a strict last page returns a null cursor. Option: on a strict page with `!hasMore`, still issue a cursor when unowned unsold beats remain outside deliveredIds, so Next flows into the fallback.
- A fallback chain ends early if a new beat is uploaded mid-chain.
- Cursor cap: handled in fallback; a strict chain over 300 ids may let a fallback page repeat an early unengaged beat (rare).
- Sold exclusives not asserted in test 13; cursor-cap stop and empty-fallback-after-cursor untested.
- Pre-existing: `decodeCursor` does not cap id count; suggest `slice(-FEED_CURSOR_MAX_IDS)`.
- fallbackPage loads the whole eligible pool each page (fine at current size).
- `rowsById` typed `Map<any, any>`; misplaced comment; tests numbered 12, 13, 15, 14.
- Test 13 "fixture beat missing" check lacks the `eligible <= 300` guard.
- Test 15 skips when unseeded; acceptance 2 cause lives only in the executor's report.

## Fix round 1 (executor)
- Blocking fixed: count query and last-resort branch removed; `fallbackPage` always uses `fallbackWhere(userId, seen)` = `{ producerId: { not: userId }, exclusiveSold: false, id: { notIn } }`; nothing qualifies → `{ beats: [], nextCursor: null }`. Orchestrator confirmed in the code.
- A strict page with strict hasMore false still gets a cursor when fallback beats remain (within FEED_CURSOR_MAX_IDS), so Next flows into fallback pages.
- New tests (16) strict→fallback chain, no repeats; (17) only own unsold beats left → empty, null cursor (scoped by hand-made cursor; would also pass on old code). Test 13 guard + sold-exclusive fixture. rowsById typed.
- feed 17/17 (twice), payouts 8/8, rec 6/6, scoring 8/8, diversify 5/5; tsc and eslint pass; prod4me_t03 dropped.
