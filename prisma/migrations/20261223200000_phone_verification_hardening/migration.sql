-- AlterTable
ALTER TABLE "User" ADD COLUMN "pendingPhone" TEXT;

-- AlterTable
ALTER TABLE "VerificationToken" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "User_pendingPhone_key" ON "User"("pendingPhone");

-- DropIndex
DROP INDEX "VerificationToken_userId_kind_idx";

-- CreateIndex
CREATE INDEX "VerificationToken_userId_kind_target_createdAt_idx" ON "VerificationToken"("userId", "kind", "target", "createdAt");

-- Invalidate legacy PHONE_VERIFY tokens once: dev hash changes from unsalted SHA-256 to HMAC-SHA256.
UPDATE "VerificationToken" SET "usedAt" = CURRENT_TIMESTAMP WHERE "kind" = 'PHONE_VERIFY' AND "usedAt" IS NULL;
