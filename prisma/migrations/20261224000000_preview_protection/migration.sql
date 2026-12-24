-- Feed preview protection: 60s watermarked derivatives + playback identity.

CREATE TYPE "PreviewStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

ALTER TABLE "Beat"
  ADD COLUMN "previewKey" TEXT,
  ADD COLUMN "previewStartSec" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "previewStatus" "PreviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "previewError" TEXT,
  ADD COLUMN "previewUpdatedAt" TIMESTAMP(3);

CREATE INDEX "Beat_previewStatus_idx" ON "Beat"("previewStatus");

CREATE TABLE "PlaybackSession" (
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "watermarkId" TEXT NOT NULL,
  "userId" TEXT,
  "ipHash" TEXT,
  "userAgentHash" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "PlaybackSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlaybackSession_tokenHash_key" ON "PlaybackSession"("tokenHash");
CREATE UNIQUE INDEX "PlaybackSession_watermarkId_key" ON "PlaybackSession"("watermarkId");
CREATE INDEX "PlaybackSession_expiresAt_idx" ON "PlaybackSession"("expiresAt");
CREATE INDEX "PlaybackSession_userId_idx" ON "PlaybackSession"("userId");
ALTER TABLE "PlaybackSession"
  ADD CONSTRAINT "PlaybackSession_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "PlaybackArtifact" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "beatId" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlaybackArtifact_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlaybackArtifact_sessionId_beatId_key" ON "PlaybackArtifact"("sessionId", "beatId");
CREATE INDEX "PlaybackArtifact_expiresAt_idx" ON "PlaybackArtifact"("expiresAt");
CREATE INDEX "PlaybackArtifact_beatId_idx" ON "PlaybackArtifact"("beatId");
ALTER TABLE "PlaybackArtifact"
  ADD CONSTRAINT "PlaybackArtifact_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "PlaybackSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaybackArtifact"
  ADD CONSTRAINT "PlaybackArtifact_beatId_fkey"
  FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlaybackAccess" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "beatId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlaybackAccess_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlaybackAccess_sessionId_createdAt_idx" ON "PlaybackAccess"("sessionId", "createdAt");
CREATE INDEX "PlaybackAccess_beatId_createdAt_idx" ON "PlaybackAccess"("beatId", "createdAt");
CREATE INDEX "PlaybackAccess_createdAt_idx" ON "PlaybackAccess"("createdAt");
ALTER TABLE "PlaybackAccess"
  ADD CONSTRAINT "PlaybackAccess_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "PlaybackSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaybackAccess"
  ADD CONSTRAINT "PlaybackAccess_beatId_fkey"
  FOREIGN KEY ("beatId") REFERENCES "Beat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PlaybackCaptureEvent" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "beatId" TEXT,
  "platform" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlaybackCaptureEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlaybackCaptureEvent_sessionId_createdAt_idx" ON "PlaybackCaptureEvent"("sessionId", "createdAt");
CREATE INDEX "PlaybackCaptureEvent_createdAt_idx" ON "PlaybackCaptureEvent"("createdAt");
ALTER TABLE "PlaybackCaptureEvent"
  ADD CONSTRAINT "PlaybackCaptureEvent_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "PlaybackSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
