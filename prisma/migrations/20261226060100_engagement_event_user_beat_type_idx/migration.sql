-- Event dedupe and feed exclusions.
CREATE INDEX CONCURRENTLY "EngagementEvent_userId_beatId_type_createdAt_idx" ON "EngagementEvent"("userId", "beatId", "type", "createdAt");
