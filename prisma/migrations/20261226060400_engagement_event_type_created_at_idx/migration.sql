-- Weekly leaderboard scans by event type within the week.
CREATE INDEX CONCURRENTLY "EngagementEvent_type_createdAt_idx" ON "EngagementEvent"("type", "createdAt");
