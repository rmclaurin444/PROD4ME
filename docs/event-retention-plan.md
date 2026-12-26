# EngagementEvent retention plan (for human approval)

Status: **proposed — no rows deleted**. This plan needs owner approval before
any retention job is enabled. No code in this change deletes events.

## Live state that must never be deleted

These event rows are current product state, not analytics history:

- `LIKE` — an active like (unlike deletes the row).
- `SAVE` — an active saved beat (unsave deletes the row).
- `NOT_INTERESTED` — a permanent hide signal read by feed exclusions.
- `FOLLOW_PRODUCER` — a follow signal tied to the follow relationship.

These rows stay indefinitely, even when older than the retention window.

## Why older events cannot be deleted yet

`lib/analytics.ts` reads `EngagementEvent` rows older than 7/30 days for the
`all` range and daily rollups. `scripts/backfill-beat-counters.ts` and the
recommendation rebuild also read history. Deleting raw rows before a rollup
exists would change dashboard numbers and leaderboard history.

## Proposed plan

1. **Add daily rollups first.** Create a rollup table keyed by
   `(day, beatId, type)` (or `(day, producerId, type)`) holding counts and
   distinct-user counts. Populate it from existing events and update it in the
   same transaction as event writes, or by a nightly backfill while raw rows
   still exist.
2. **Point analytics at rollups for old windows.** `range=all` and windows
   older than 90 days read rollups. Recent windows can stay direct SQL.
3. **Verify parity.** Compare rollup totals vs raw totals for a 30-day sample
   and the last 12 months before deleting anything.
4. **Retain raw rows for 180 days** (proposed), except the live-state types
   above which are kept permanently. A weekly job would delete batches of
   old non-live events (`PLAY_*`, `LISTEN`, `REPLAY`, `TAG_TAP`, `OFFER`,
   `BUY`, `COMMENT`, `SKIP`, `SHARE`, `STREAM`, `FOLLOW_PRODUCER`) older than
   the cutoff, in chunks to avoid long locks.
5. **Keep `BUY`/license events** if any audit requirement needs them, or keep
   their rollup plus the existing `Payment`/`License` rows (which already
   record purchases).

## Rollout / rollback

- Ship rollup creation + dual-read with no deletion first. Compare counts.
- Turn on deletion only after approval; log deleted batch counts.
- Rollback: stop the delete job. Rollups remain; raw history stops shrinking.

**Approval needed:** retention window (proposed 180 days), rollup schema, and
whether `BUY`/`COMMENT` need longer retention.
