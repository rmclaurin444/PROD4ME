-- Precomputed current-week leaderboard, replaced atomically by the
-- live-leaderboard cron. Past weeks stay in LeaderboardSnapshot.
CREATE TABLE "LiveLeaderboardEntry" (
    "id" TEXT NOT NULL,
    "weekStart" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "beatId" TEXT,
    "producerId" TEXT,
    "score" DOUBLE PRECISION NOT NULL,
    "breakdown" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiveLeaderboardEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LiveLeaderboardEntry_weekStart_kind_rank_key" ON "LiveLeaderboardEntry"("weekStart", "kind", "rank");

CREATE INDEX "LiveLeaderboardEntry_weekStart_kind_idx" ON "LiveLeaderboardEntry"("weekStart", "kind");

CREATE INDEX "LiveLeaderboardEntry_weekStart_kind_producerId_idx" ON "LiveLeaderboardEntry"("weekStart", "kind", "producerId");
