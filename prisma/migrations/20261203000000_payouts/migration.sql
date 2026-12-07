-- Prompt 18: producer payout schedules, cash-out payouts, payout history.

CREATE TYPE "PayoutSchedule" AS ENUM ('DAILY', 'WEEKLY', 'MANUAL');
CREATE TYPE "PayoutMethod" AS ENUM ('STANDARD', 'INSTANT');
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'IN_TRANSIT', 'PAID', 'FAILED', 'CANCELED');

-- How the producer gets paid: automatic (Stripe's rolling schedule) or
-- manual (funds stay in the balance until the producer cashes out).
ALTER TABLE "User" ADD COLUMN "payoutSchedule" "PayoutSchedule" NOT NULL DEFAULT 'DAILY';

-- One row per Stripe payout (started by the app or by the automatic
-- schedule), kept current by the payout webhook.
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "producerId" TEXT NOT NULL,
    "stripePayoutId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "method" "PayoutMethod" NOT NULL DEFAULT 'STANDARD',
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "arrivalDate" TIMESTAMP(3),
    "failureMessage" TEXT,
    "bankLast4" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Payout_stripePayoutId_key" ON "Payout"("stripePayoutId");
CREATE INDEX "Payout_producerId_createdAt_idx" ON "Payout"("producerId", "createdAt");

ALTER TABLE "Payout" ADD CONSTRAINT "Payout_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
