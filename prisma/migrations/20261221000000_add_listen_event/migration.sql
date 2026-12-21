-- Partial-listen taste signal for 3–50% listening (no new table; STREAM stays
-- weight 0). Postgres 12+ allows ADD VALUE inside a migration; the value is
-- not used in this same script.
ALTER TYPE "EngagementEventType" ADD VALUE IF NOT EXISTS 'LISTEN' BEFORE 'TAG_TAP';
