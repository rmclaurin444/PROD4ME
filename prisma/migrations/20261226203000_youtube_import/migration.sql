-- CreateEnum
CREATE TYPE "YouTubeImportStatus" AS ENUM ('QUEUED', 'PROCESSING', 'READY', 'FALLBACK_REQUIRED', 'FAILED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Beat" ADD COLUMN "youtubeVideoId" TEXT;

-- CreateTable
CREATE TABLE "YouTubeImport" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "channelId" TEXT,
    "title" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "status" "YouTubeImportStatus" NOT NULL DEFAULT 'QUEUED',
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "audioKey" TEXT,
    "artKey" TEXT,
    "sourceKey" TEXT,
    "peaks" JSONB,
    "durationSec" INTEGER,
    "rightsConfirmedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "beatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YouTubeImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Beat_producerId_youtubeVideoId_idx" ON "Beat"("producerId", "youtubeVideoId");

-- CreateIndex
CREATE UNIQUE INDEX "YouTubeImport_beatId_key" ON "YouTubeImport"("beatId");

-- CreateIndex
CREATE INDEX "YouTubeImport_producerId_youtubeVideoId_idx" ON "YouTubeImport"("producerId", "youtubeVideoId");

-- CreateIndex
CREATE INDEX "YouTubeImport_producerId_createdAt_idx" ON "YouTubeImport"("producerId", "createdAt");

-- CreateIndex
CREATE INDEX "YouTubeImport_status_expiresAt_idx" ON "YouTubeImport"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "YouTubeImport" ADD CONSTRAINT "YouTubeImport_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YouTubeImport" ADD CONSTRAINT "YouTubeImport_beatId_fkey" FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE SET NULL ON UPDATE CASCADE;
