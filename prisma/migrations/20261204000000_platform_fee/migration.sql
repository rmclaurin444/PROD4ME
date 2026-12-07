-- Prompt 19: editable platform fee + minimum paid price, locked-in fee rate
-- per payment, and the weekly payout default.

-- Admin-editable settings, read through lib/platform-settings.ts (cached 60s,
-- falls back to PLATFORM_FEE_PERCENT × 100 and $5 when rows are missing).
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- The fee rate (basis points) in effect when checkout started. Null on
-- payments made before Prompt 19; receipts and analytics keep using the
-- stored applicationFeeCents either way.
ALTER TABLE "Payment" ADD COLUMN "feeBps" INTEGER;

-- Prompt 18 defaulted new producers to Daily payouts; each automatic payout
-- costs PROD4ME a Stripe Connect fee, so new producers now default to Weekly
-- (producers who already picked a schedule are untouched).
ALTER TABLE "User" ALTER COLUMN "payoutSchedule" SET DEFAULT 'WEEKLY';
