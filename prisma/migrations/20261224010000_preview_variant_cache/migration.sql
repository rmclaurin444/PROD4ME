-- Reusable per-beat watermarked variant cache (cohorts of playback sessions).

CREATE TABLE "PreviewVariant" (
  "id" TEXT NOT NULL,
  "beatId" TEXT NOT NULL,
  "slot" INTEGER NOT NULL,
  "watermarkId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PreviewVariant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PreviewVariant_watermarkId_key" ON "PreviewVariant"("watermarkId");
CREATE UNIQUE INDEX "PreviewVariant_beatId_slot_key" ON "PreviewVariant"("beatId", "slot");
CREATE INDEX "PreviewVariant_beatId_idx" ON "PreviewVariant"("beatId");
CREATE INDEX "PreviewVariant_expiresAt_idx" ON "PreviewVariant"("expiresAt");
ALTER TABLE "PreviewVariant"
  ADD CONSTRAINT "PreviewVariant_beatId_fkey"
  FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
