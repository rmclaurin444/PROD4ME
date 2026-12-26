-- Popularity and notification lookups by beat and time.
CREATE INDEX CONCURRENTLY "EngagementEvent_beatId_createdAt_idx" ON "EngagementEvent"("beatId", "createdAt");
