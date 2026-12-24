-- Beat and playlist visibility (owner-only PRIVATE items stay out of discovery/public profiles)
CREATE TYPE "Visibility" AS ENUM ('PUBLIC', 'PRIVATE');

ALTER TABLE "Playlist"
  ADD COLUMN "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC';

ALTER TABLE "Beat"
  ADD COLUMN "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC';
