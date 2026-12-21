-- Strong negative explicit-feedback event from the beat menu (no new table).
-- Postgres 12+ allows ADD VALUE inside a migration; the value is not used in
-- this same script.
ALTER TYPE "EngagementEventType" ADD VALUE IF NOT EXISTS 'NOT_INTERESTED' BEFORE 'TAG_TAP';
