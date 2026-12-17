---
name: prod4me-feed-ranking
description: Rules, known defects, and test method for PROD4ME's beat feed ranking. Use before changing anything in lib/recommendations, /api/feed, /api/events, engagement weights, taste or tag vectors, cold start, explore slots, feed diversity, or producer exposure, and when the feed feels random, repetitive, stale, or unfair to new producers. Not for the weekly leaderboard.
---

# PROD4ME feed ranking

The feed has three stages. Know which one you are changing.

| Stage | Where | Job |
|---|---|---|
| Retrieve | `getCandidates` in `scoring.ts` | Up to 200 eligible beats by tag-vector similarity |
| Score | `buildContext`, `scoreBeat` in `scoring.ts` | Similarity, producer affinity, recency, popularity |
| Compose | `getFeedPage` in `feed.ts` | 8 ranked + 2 explore slots, paging, fallback |

`vectors.ts` builds the vectors. `constants.ts` holds every tunable number.

## Hard rules

- Diagnose first. Report the cause and the proposed change, then wait for approval before editing.
- One ranking change per commit, so its effect can be measured alone.
- Every number goes in `constants.ts`. `SCORE_WEIGHTS` must total 1.0.
- Keep exclusions in every path: own beats, sold exclusives, 7-day seen rule, ids already in the cursor.
- Read and write vector columns only through raw SQL. Prisma cannot handle `Unsupported` columns.
- STREAM is a display count, weight 0. Never make it a taste or popularity signal.
- The Following tab stays chronological and unranked.
- No manual filter controls. Tag taps are the only filter.
- Do not touch `lib/leaderboard/**`. Its weights are separate on purpose.
- Never show a blank feed while eligible beats exist.

## Known defects (seen on `debugging`, commit f04eb44)

Check that each still exists before fixing it. Fix in this order.

1. **Follow bonus never fires.** `getFeedPage` calls `rankCandidates(userId, { excludeBeatIds })` without `followedProducerIds`, and tag mode passes `[]`. Load the ids from `prisma.follow` and pass them in both places.
2. **Cold start ends too early.** The gate counts all events over all time, including weight-0 STREAMs. A user with 5 streams and nothing else has a NULL `tasteVector`, so `rankCandidates` returns `[]` and the page is all random beats. Use cold start whenever `tasteVector` is NULL, and count only non-zero-weight events inside `EVENT_WINDOW_DAYS`.
3. **Cold start ignores signup genres.** `User.interests` is never read by `/api/feed`. For cold users, build a temporary vector from the interest tags' `vectorIndex` values and use it for similarity. Do not store it as `tasteVector`.
4. **Popularity counts skips and streams.** `buildContext` and `eventCountsFor` count every event row, so a beat that people skip looks popular. Count distinct users with positive-weight events, excluding the beat's own producer.
5. **Producer affinity has no floor.** Skips can push it far below -1, which outweighs a perfect tag match. Clamp the normalized value to a fixed range such as [-1, 1].
6. **New beats with no events score 0 in cold start,** because the formula is popularity x recency. Use a weighted sum, or smooth popularity with a prior.
7. **No diversity step.** Nothing limits one producer from filling a page. See below.
8. **Tag mode returns every matching beat in one response.** Slice to `FEED_PAGE_SIZE` after ranking.
9. **Tag slots run out at 256.** Later tags get a NULL `vectorIndex` and are invisible to ranking. Report current usage with `SELECT count(*), max("vectorIndex") FROM "Tag"`. Merging synonym tags comes before widening the vector.
10. **The HNSW index is unused** because the query sorts by the alias `sim DESC`. It is only worth fixing when the catalog is large enough for EXPLAIN ANALYZE to show a slow scan. To fix it, sort by `b."tagVector" <=> $1::vector` ascending AND raise `hnsw.ef_search` to at least `CANDIDATE_LIMIT`. With the default of 40 the query silently returns about 40 rows instead of 200. `SET LOCAL` needs the same transaction as the query. The seen and own-beat filters remove rows after the index scan, so also consider `hnsw.iterative_scan` (pgvector 0.8+).

## Adding diversity

Put it in a new pure function, `lib/recommendations/diversify.ts`, called after scoring and before slicing to the page.

- Greedy re-rank (MMR): pick the beat with the highest `lambda * score - (1 - lambda) * maxSimilarityToAlreadyPicked`. Start with lambda 0.7.
- Cap each producer at 2 beats per page. Relax the cap if the pool cannot fill the page.
- New-producer exposure: a small bonus that shrinks as a beat gathers impressions. Keep it smaller than the similarity weight.
- Keep it deterministic. Only `refresh=1` and explore slots may use randomness.

Do not add a trained model. The catalog and traffic are too small to train one, and a wrong model is harder to debug than these formulas.

## Proving a change helped

Passing tests show the code runs. They do not show that the ranking is better. Do both.

**Tests** (local database only, they create and delete rows):

```
node --env-file=.env --test scripts/scoring.test.ts
node --env-file=.env --test scripts/feed.test.ts
node --env-file=.env --test scripts/rec.test.ts
pnpm exec tsc --noEmit
```

For each defect, write a test that fails before the fix. Test at `getFeedPage` level as well as `scoreBeat`. The follow bonus passed its unit test while being dead in the real feed.

**Before and after comparison.** Seed the same data each time with `node --env-file=.env scripts/seed-dev-dump.ts --seed 42`. Hold out each user's most recent positive events, rebuild their vector without them, rank, and report a table of old vs new:

| Metric | Meaning |
|---|---|
| Recall@10 | Share of held-out liked beats that reach page one |
| Max beats per producer on page one | Repetition |
| Distinct producers shown across all users | Catalog coverage |
| Share of page one from producers with under 10 events | Exposure for new producers |
| p95 `getFeedPage` time | Speed |

Remove held-out beats from the seen rule during this evaluation or recall will always be 0. Seeded users are synthetic, so treat results as a regression check and not as proof of real taste. If recall drops more than 5%, stop and report it.

## Rejected experiments (ranking-experiments tag)

- **Producer decay** (replacing MMR): paired eval showed recall@10 cut 28%.
- **Beta(1,9) new-beat slot** (replacing one random explore slot): paired eval cut new-producer share from 5.0% to 0.1%.
- Do not retry either without real user data.

## Report format

Cause, files changed, before/after table, tests run with real output, anything noticed but not changed.
