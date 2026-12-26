# Scaling fixes: local measurements and follow-ups

These are local measurements against disposable Postgres databases (Dec 26,
2026), not a staging load test.

- **Rate-limit upsert cost** (`scripts/measure-rate-limit.ts`, 1,000 calls):
  mean 0.393 ms, p50 0.369 ms, p95 0.492 ms, p99 0.758 ms. Added per-user
  limits: `/api/events` 240/min, `/api/feed` 120/min.
- **Vector candidate query** on a synthetic 100,000-beat table with 90,000
  recent seen events for the viewer: `getCandidates` returned all 200
  candidates (none seen) in ~120 ms; `EXPLAIN` showed the HNSW index scan
  once `publicBeatSql` uses a `NOT IN` suspended-producer subquery.
- **Cold feed on 100,000 beats / 90,000 seen events**: ~535–755 ms locally
  before any production tuning, with all candidate sources bounded to <=400
  rows per query and 400 per merge. Worth re-measuring on staging with
  `BeatStats` populated by the worker.
- **Event retention** plan is in `docs/event-retention-plan.md`; no rows have
  been deleted. Human approval is required before scheduling any deletion.
- **Final load test** against staging has not been run yet (needs Stripe test
  mode, email disabled, 100k beats / 300k users / 10M events, 3,000 active
  users). Targets remain p95 <500 ms feed / <200 ms events, error rate <0.1%,
  stable DB connections and job backlog for 30 minutes.
