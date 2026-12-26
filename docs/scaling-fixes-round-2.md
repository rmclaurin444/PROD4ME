# Scaling fixes, round 2: background jobs and leaderboard

Follow-up to `docs/scaling-fixes.md`. That work was verified on Dec 26, 2026 with a real worker and with 40,000 beats and 2 million events. These six problems remain.

The production build failure found in the same check is already fixed: genre constants now live in `lib/genres.ts`.

## Working rules

- The working rules in `docs/scaling-fixes.md` still apply, including the one about Prisma dropping the vector index.
- Do the fixes in order, one commit each. Fixes 2 and 5 both change queue definitions.
- For each bug, write a failing test first, then fix it.
- **Existing queues ignore new options.** `ensureQueues` calls `createQueue`, which leaves a queue that already exists unchanged. Make it also call `updateQueue`, so changed settings reach deployed databases.
- **Test the worker with fake services.** Use a disposable database, an empty `STRIPE_SECRET_KEY`, and `RESEND_BASE_URL` pointing at a closed local port. Set these explicitly, because Prisma loads `.env` by itself and would supply the real values.
- Run `npx next build` as well as the usual checks after every fix. Type checks, lint and tests all passed while the build was broken.

## Must fix

### 1. Taste updates are dropped

**Problem:** `enqueueTasteRebuild` in `lib/jobs/queue.ts` uses `sendThrottled`. Once a user's job has run, any further send in the same 30-second window is discarded. In the check, a second like in the window never reached the taste vector.

**Fix:** use `sendDebounced` with the same arguments. It moves the extra send to the next window. Correct the comment above the function too.

**Done when** a test with a running worker shows this sequence:

1. Record an event, enqueue, and wait for the rebuild.
2. Record a second event in the same window and enqueue.
3. The taste vector includes the second event within about 60 seconds, with no further activity.
4. Many sends in one window create at most two jobs.

### 2. Failed emails are never retried

**Problem:** in `lib/emails/send.ts`, `deliver` catches provider errors and returns `false`. The handler then returns normally and the job is marked completed. `sendToArtists` also swallows errors. In the check, both sale emails failed and the job still completed with no retry.

A related bug: `sendPaymentEmails` claims `receiptSentAt` before building the email. If building it throws, the claim is never released, so a retry skips the receipt.

**Fix:**

- Build the email body before claiming.
- When sending fails, release the claim, then throw.
- In `sendPaymentEmails`, try both the receipt and the sale notice, then throw if either failed. One failure must not block the other.
- In `sendToArtists`, try every recipient, then throw if any failed. The send-once claims stop a retry from emailing the others twice.
- Keep addresses and email content out of errors, because pg-boss stores them.
- The current 5 retries cover only about 15 minutes. Use about 12 retries with `retryDelayMax: 3600`, which covers roughly 6 hours.
- Keep development behavior: `sendEmail` returning `{ sent: false }` with no API key is not a failure.

**Done when** tests cover each of these:

- The provider fails once, then recovers: the job retries and each recipient gets exactly one email.
- The receipt fails and the sale notice succeeds: only the receipt is retried.
- The email template throws: `receiptSentAt` is still null.

### 3. The leaderboard refresh is too slow

**Problem:** `refreshLiveLeaderboard` took 50 seconds with 4,000 producers. The cron job's limit is 60 seconds. `producerQuery` in `lib/leaderboard/score.ts` accounts for 46 of them, because its `listeners` and `ORDER BY` subqueries rescan `eligible` for every producer. The beat query took 2 seconds.

**Fix:**

- Compute listeners once for all producers: `UNION` the `(producerId, user_id)` pairs from `eligible` and `license_listeners`, group by producer, and join the result to `producer_agg`.
- Replace the `ORDER BY` subquery with a join to `producer_listeners`. It counts event listeners only, while the returned `listeners` also includes license holders. Keep both meanings.
- Move the refresh from the cron route to a scheduled worker job, as `beat-stats-refresh` does, so it isn't tied to an HTTP timeout. Then remove the `cron-live-leaderboard` route and its section in `DEPLOY.md`.
- Queue one refresh at worker startup if the current week has no rows.

**Done when:**

- A test compares the old and new queries on a small dataset with ties, licenses and free claims, and the rows, order and listener counts match.
- The refresh takes under 10 seconds with 4,000 producers, 40,000 beats and 2 million events.
- Two refreshes started together leave one complete board.

## Should fix

### 4. The worker starts with missing settings

**Problem:** only the web app checks its environment, through `instrumentation.ts`. Without `APP_URL`, the worker started normally and then every receipt job failed.

**Fix:**

- Call `enforceProductionEnv()` from `lib/env.ts` at the top of `main()` in `worker/index.ts`, before connecting to anything.
- That check only requires variables when `NODE_ENV=production`, which `next start` sets but `tsx` doesn't. Add `NODE_ENV=production` to the worker variables in `DEPLOY.md` section 4a.
- Change the error text so it doesn't refer only to the web service.

**Done when** the worker, run with `NODE_ENV=production` and no `APP_URL`, exits with code 1 and names the missing variable.

### 5. Refund alerts repeat

**Problem:** `/api/cron/alerts` runs every 5 minutes and alerts while any `refund-retry` job is in the failed state. Failed jobs are kept for 7 days, so one failure can alert for a week. The worker also sends its own alert on the last attempt.

**Fix:**

- Give the `refund-retry` and `email` queues a pg-boss `deadLetter` queue. Create the dead-letter queue first.
- Have the worker send one alert for each dead-lettered job. This also catches jobs that expired or crashed, which the handler's own alert misses.
- Remove the refund alert from both `handleRefundRetry` and the cron route. Keep the connection and backlog alerts, and leave dead-letter jobs out of the backlog count.
- Include the payment or job id, but no email address.

**Done when** a refund that uses up its retries sends exactly one alert, and running the alerts cron afterwards sends no more.

### 6. Search index names don't match the schema

**Problem:** the migrations created `User_name_trgm_idx` and `User_username_trgm_idx`, but `schema.prisma` implies `User_name_idx` and `User_username_idx`. The next `prisma migrate dev` will generate renames.

**Fix:** add `map: "User_name_trgm_idx"` and `map: "User_username_trgm_idx"` to the two `@@index` lines on `User`. No migration is needed.

**Done when** `prisma migrate diff` from a freshly migrated database to the schema shows only the known `DROP INDEX "Beat_tagVector_hnsw_idx"`.

## Decision for the owner

**Emails when the worker crashes mid-send.** The send-once claim is saved before sending, so a crash between the two loses that email. Releasing old claims automatically would fix that, but could occasionally send an email twice. Leave this as it is unless the owner chooses otherwise.

## Final check

1. Type checks, lint, unit tests, database tests and `npx next build` all pass.
2. Start the real worker on a disposable database with fake services. Confirm fixes 1, 2 and 5 from the stored jobs and data, not only from unit tests.
3. Report what was run and the results, including anything skipped.

Deploy the worker with or before the web app, because receipts and offer emails depend on it. The staging load test in `docs/scaling-fixes.md` still needs to be run after these fixes.
