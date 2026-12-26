-- Weekly leaderboard license scans.
CREATE INDEX CONCURRENTLY "License_createdAt_idx" ON "License"("createdAt");
