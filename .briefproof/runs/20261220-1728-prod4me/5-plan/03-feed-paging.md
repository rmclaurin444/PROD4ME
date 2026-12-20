# T03 · Feed fallback reachable and paged; test 12 deterministic (R03 of this run = base R32)

Goal: spec §3.

Owns (nothing else):
- `lib/recommendations/feed.ts`
- `scripts/feed.test.ts`
- `lib/recommendations/config.ts` only if a constant must change (say why)

Acceptance:
1. When ranking and explore give no ids, the fallback tier runs. It no longer
   returns early at the `pageIds.length === 0` check. Fallback pages exclude cursor
   ids, return a `nextCursor` while more fallback beats remain, and never repeat a
   beat within one cursor chain.
2. Find out why the seeded artist got 0 beats and no cursor from `/api/feed`. For
   example, the 7-day engagement exclusion after browsing: check the
   `EngagementEvent` rows. Report the cause. On a freshly seeded database, the
   seeded artist (`artist@test.com`) gets at least 2 pages from `getFeedPage`
   through its cursor.
3. Test (12) no longer depends on other beats in the database. It uses its own
   fixture, for example a tag-scoped call or by excluding non-fixture beats, so
   that the short page really happens. A new test covers the empty-ranked fallback
   paging.
4. `node --env-file=.env --env-file=.env.local --test scripts/feed.test.ts` gives
   0 failures. Run it with
   `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/prod4me_t03`
   (create it, migrate and seed it as in interfaces.md, and drop it when done).
   Never use `prod4me`. Set the variable on the command line; do not edit `.env`.
5. Also run `scripts/payouts.test.ts` and the other `scripts/*.test.ts` that touch
   feed code, against `prod4me_t03`. `npx tsc --noEmit` passes.
