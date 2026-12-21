-- Positive taste signal when a looping beat wraps and plays again (no new
-- table). Postgres 12+ allows ADD VALUE inside a migration; the value is not
-- used in this same script.
ALTER TYPE "EngagementEventType" ADD VALUE IF NOT EXISTS 'REPLAY' BEFORE 'TAG_TAP';
