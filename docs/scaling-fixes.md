# Scaling fixes: implementation handoff

Goal: PROD4ME stays correct and fast with hundreds of thousands of users. The bar for every request path is **bounded work**: rows read must not grow with the size of the catalog, the user table or the event history.

These findings come from reading the code. No load test or production query plan has been run, so measure before and after each task.

## Already done

These changes are on the `debugging` branch and may still be uncommitted. Build on them:

- `lib/finalize.ts` claims the payment and the exclusive with conditional updates, and refunds any paid session it can't fulfil. The Stripe webhook returns 500 while a refund is failing, so Stripe redelivers.
- `lib/beat-visibility.ts` holds the one rule for "publicly available beat". Use `publicBeatWhere` / `publicBeatSql` in every new discovery or purchase query.
- `lib/purchase-safety.test.ts` covers both.

## Working rules

- Read `AGENTS.md` first. This Next.js version differs from your training data.
- Do one task per pull request, in order. Tasks 1–6 are independent of each other; 7–10 build on them.
- Stay on Postgres and the existing Next.js app. Microservices, Redis and a separate vector database are out of scope.
- **Prisma drops the vector index.** It can't represent an HNSW index on an `Unsupported` column, so `prisma migrate dev` adds `DROP INDEX "Beat_tagVector_hnsw_idx"` to new migrations. Generate with `--create-only` and delete that line every time.
- **Indexes on large live tables** need `CREATE INDEX CONCURRENTLY`, which can't run in a transaction. Put each one alone in its own migration file.
- Run database tests against a disposable, migrated database, never the dev one:
  - `TEST_DATABASE_URL=<url> pnpm test`
  - `DATABASE_URL=<url> node --env-file=.env --env-file=.env.local --test scripts/<name>.test.ts` for `feed`, `rec`, `scoring` and `payouts`. A `DATABASE_URL` set in the shell overrides the env files.
- Every task also requires `npx tsc --noEmit`, `pnpm lint`, `pnpm test` and those four scripts to pass.

## Tasks

### 1. Audit past payments (read-only)

The old finalization code could sell an exclusive twice, and could leave a buyer charged with a `FAILED` or `PENDING` payment and no license.

- Write a script that lists beats with more than one `EXCLUSIVE` license.
- Have it list `FAILED` and `PENDING` payments whose Stripe Checkout session is `paid` and whose charge isn't fully refunded. Look up Stripe by `stripeSessionId`; the old code didn't save the payment intent on these rows.
- Report only. A human decides on refunds.

**Done when** the script makes no writes to the database or Stripe, and prints both lists with payment ids.

### 2. Stop logging every query

`lib/prisma.ts` sets `log: ['query']` in all environments.

**Done when** production logs only `warn` and `error`, and query logging in development is opt-in through an env var.

### 3. Restore and use the vector index

Migration `20261226052302_admin_support_console` drops `Beat_tagVector_hnsw_idx`. Separately, `getCandidates` in `lib/recommendations/scoring.ts` uses `ORDER BY sim DESC`, where `sim` is `1 - distance`. An HNSW index can only serve ascending distance.

- Recreate the index in a new migration. Leave the old migration unedited.
- Order by `b."tagVector" <=> $taste::vector` ascending.
- Filters apply after the index scan, so a plain scan can return far fewer than `CANDIDATE_LIMIT` rows. Use pgvector's iterative scan (0.8+; local is 1.0.0, check production) with `SET LOCAL` in the same transaction as the query.

**Done when** `EXPLAIN ANALYZE` on 100,000 beats shows the HNSW index in use, and a user with many recently seen beats still gets a full candidate set.

### 4. Add the missing indexes

Candidates, to be confirmed with `EXPLAIN ANALYZE` on seeded data:

| Table | Columns | Used by |
|---|---|---|
| `EngagementEvent` | `(userId, beatId, type, createdAt)` | event dedupe, feed exclusions |
| `EngagementEvent` | `(beatId, createdAt)`, replacing `(beatId)` | popularity, notifications |
| `EngagementEvent` | `(type, createdAt)` | leaderboard |
| `Beat` | `(playlistId)`, dropped by the same migration as the vector index; add it to `schema.prisma` | playlist pages, home page |
| `Payment` | `(stripePaymentIntentId)` | `charge.refunded` webhook |
| `License` | `(createdAt)` | weekly leaderboard |
| `User` | trigram GIN on `name` and `username` (`pg_trgm`) | `/api/users/search` |

**Done when** each index added is shown in use by a real query's plan. Leave out any that aren't, since each one slows event writes.

### 5. Precompute the live leaderboard

`app/explore/page.tsx` calls `scoreWeek` on every guest visit with no cache. `/api/leaderboard` caches for 15 minutes, but per process, and simultaneous misses all recompute. `scoreWeek` scans the week's events plus all-time likes.

- Compute the current week in a scheduled job every 10–15 minutes, and store the result in a **new** table that both callers read.
- Keep current-week rows out of `LeaderboardSnapshot`: `snapshotPreviousWeek` skips any week that already has rows, so they would block the final snapshot.
- `/api/leaderboard` returns the caller's own rank (`mine`) even outside the top 50, so store every scored producer and beat.
- Replace each week's rows atomically, so readers never see a partial board.
- Add the cron service to `DEPLOY.md` section 4, following the existing pattern.

**Done when** no request path calls `scoreWeek`, and `mine` is still right for a producer ranked below 50.

### 6. Bound the home page

`app/page.tsx` loads every producer, every like and save the user has made, and all of a producer's own beats.

- **Producers:** remove the query and the `producers` prop. `components/app/app-shell.tsx` only uses it for two find-by-id lookups; get those fields from the beat or the profile endpoint.
- **Likes and saves:** send liked/saved state only for the beats being returned, including beats from `/api/feed`. Paginate the Saved Beats list.
- **Own beats and playlists:** paginate.
- **`expireStaleOffers()`:** this app-wide write runs on page load, notifications, offers, checkout and analytics. Leave it to cron and checkout, and have reads treat overdue offers as expired using `offerExpired` in `lib/offers.ts`.

**Done when** the page's query count and rows read are the same with 100 producers as with 50,000, and overdue offers still never display as active between cron runs.

### 7. Add a background job queue

Work is currently done inside the request or fired and forgotten, so it is slow or lost on restart.

- Use a Postgres-backed queue (default: `pg-boss`) with a separate Railway worker service.
- **Taste updates:** replace the `rebuildUserVector` calls in `app/api/events/route.ts`, `lib/follows.ts` and `lib/recommendations/record.ts` with one deduplicated job per user, at most every 30 seconds. Today's code awaits the rebuild on purpose so the next page reflects it; the short delay is an intended change. Already-seen exclusions read events directly and are unaffected.
- **Emails:** move `afterResponse` email sends to jobs. Keep the existing send-once guards (`EmailLog`, `receiptSentAt`, `saleNoticeSentAt`).
- **Refunds:** add a retry job for refunds still failing after Stripe stops redelivering, and alert when one exhausts its retries. Reuse the refund logic in `lib/finalize.ts`.

**Done when** `POST /api/events` does no work proportional to the user's history, killing the worker mid-job loses nothing, and running any job twice has no extra effect.

### 8. Rebuild feed candidate selection

This is the largest risk. In `lib/recommendations/feed.ts`, these load every eligible beat per request: cold start, tag mode, `fallbackPage` and `exploreBeats`. The first three also pass every id to raw SQL as a parameter, which should fail outright at around 32,000 beats.

- Add a per-beat stats table with popularity (same rules as `positiveEngagerCounts`), impressions and producer event totals. Refresh it on a schedule using task 7's worker.
- Put candidate selection behind one small module: given a user, mode, exclusions and limit, it returns at most a few hundred candidates. Hide the sources inside it: popular, newest, nearest to the interest or taste vector, and random.
- Read popularity, `beatImpressionCounts` and `producerEventCounts` from the stats table.
- Choose random beats with an indexed random key, not by loading all ids.
- Keep the scoring formula, diversity rules, cursor format and `caughtUp` behavior.

**Done when** every feed mode works with 100,000 beats, no feed query returns more than about 500 rows, and `scripts/feed.test.ts` passes without weakened assertions.

### 9. Make messaging cheap to poll

Open threads poll every 4 seconds, the conversation list every 15 and the unread badge every 30. The unread count aggregates messages each time.

- Store `unreadCount` on `ConversationParticipant`. Increment it in the send transaction, reset it on read, and backfill it in the migration.
- Paginate `GET /api/conversations`.
- Back off polling when a thread is idle.

**Done when** the badge request reads only the caller's participant rows, and a test covers sending and reading at the same time.

### 10. Protect and operate it

- **Rate limits:** add per-user limits to `/api/events` and `/api/feed`. `checkRateLimit` writes to Postgres on every call, so measure that cost on these routes.
- **Connections:** set an explicit Prisma pool size, so that instances × pool size, plus the worker, stays under the Postgres limit. Document it in `DEPLOY.md`.
- **Recovery:** document automated backups and complete one test restore.
- **Alerts:** cover error rate, p95 latency, database connections, job backlog and failed refunds.
- **Event growth:** propose a retention plan for human approval before deleting anything. `LIKE`, `SAVE` and `NOT_INTERESTED` rows are live state and must stay. `lib/analytics.ts` reads older events, so roll them up first.

**Done when** each item is in place or documented, and the retention plan has been submitted for approval.

## Final check: load test

Run against staging with Stripe in test mode and email disabled. Seed 100,000 beats, 300,000 users and 10 million events. Simulate 3,000 active users mixing feed, events, polling and Explore.

Starting targets, to be adjusted by the owner:

- p95 under 500 ms for feed pages and under 200 ms for event writes
- error rate under 0.1%
- database connections and job backlog stable for 30 minutes

Report results against each target, including any that miss.
