-- Prompt 17: pay producers with Stripe Connect (destination charges).

-- CreateEnum
CREATE TYPE "PayoutsStatus" AS ENUM ('NOT_STARTED', 'PENDING', 'ACTIVE', 'ACTION_REQUIRED');

-- AlterTable: the producer's connected account (Accounts v2) and its cached
-- payout status. Identity and bank details stay at Stripe.
ALTER TABLE "User" ADD COLUMN "stripeAccountId" TEXT,
ADD COLUMN "payoutsStatus" "PayoutsStatus" NOT NULL DEFAULT 'NOT_STARTED';

-- AlterTable: how each payment was split, who it pays, and refunds.
-- Existing payments (before Connect) keep NULLs.
ALTER TABLE "Payment" ADD COLUMN "applicationFeeCents" INTEGER,
ADD COLUMN "producerAmountCents" INTEGER,
ADD COLUMN "producerId" TEXT,
ADD COLUMN "refundedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "User_stripeAccountId_key" ON "User"("stripeAccountId");

-- CreateIndex
CREATE INDEX "Payment_producerId_status_idx" ON "Payment"("producerId", "status");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
