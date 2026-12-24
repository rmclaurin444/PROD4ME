-- Full-length previews: pinned slot 0 + background cold-slot warm queue.
-- Beat.previewStartSec is intentionally left in place for rolling-deploy
-- compatibility with the previous app version; new code no longer reads/writes it.

ALTER TABLE "PreviewVariant" ALTER COLUMN "expiresAt" DROP NOT NULL;

CREATE TYPE "PreviewWarmStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED');

CREATE TABLE "PreviewWarmJob" (
  "id" TEXT NOT NULL,
  "beatId" TEXT NOT NULL,
  "slot" INTEGER NOT NULL,
  "status" "PreviewWarmStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PreviewWarmJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PreviewWarmJob_beatId_slot_key" ON "PreviewWarmJob"("beatId", "slot");
CREATE INDEX "PreviewWarmJob_status_updatedAt_idx" ON "PreviewWarmJob"("status", "updatedAt");
ALTER TABLE "PreviewWarmJob"
  ADD CONSTRAINT "PreviewWarmJob_beatId_fkey"
  FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
