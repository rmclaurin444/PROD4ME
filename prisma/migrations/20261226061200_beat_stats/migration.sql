-- Per-beat feed stats, refreshed by the worker. A trigger creates a stats row
-- (with a random key) for every new beat so random selection always has an
-- indexed key; the periodic refresh fills popularity/impressions/producer totals.
CREATE TABLE "BeatStats" (
    "beatId" TEXT NOT NULL,
    "popularity" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "producerEvents" INTEGER NOT NULL DEFAULT 0,
    "randomKey" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeatStats_pkey" PRIMARY KEY ("beatId")
);

ALTER TABLE "BeatStats"
  ADD CONSTRAINT "BeatStats_beatId_fkey"
  FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "BeatStats_randomKey_idx" ON "BeatStats"("randomKey");

CREATE INDEX "BeatStats_popularity_idx" ON "BeatStats"("popularity");

CREATE TABLE "FeedStatsRefresh" (
    "id" INTEGER NOT NULL,
    "refreshedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedStatsRefresh_pkey" PRIMARY KEY ("id")
);

INSERT INTO "BeatStats" ("beatId", "randomKey")
SELECT "id", random() FROM "Beat"
ON CONFLICT ("beatId") DO NOTHING;

CREATE OR REPLACE FUNCTION create_beat_stats() RETURNS trigger AS $$
BEGIN
  INSERT INTO "BeatStats" ("beatId", "randomKey")
  VALUES (NEW."id", random())
  ON CONFLICT ("beatId") DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER beat_stats_after_insert
AFTER INSERT ON "Beat"
FOR EACH ROW
EXECUTE FUNCTION create_beat_stats();
