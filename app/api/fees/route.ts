import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { getFeeBps, getMinPaidPriceCents } from '@/lib/platform-settings'

export const dynamic = 'force-dynamic'

/**
 * GET /api/fees — the live platform fee (percent) and minimum paid price
 * (Prompt 19). Backs every "You'll earn $X after the N% PROD4ME fee"
 * preview and the minimum-price validation on producer screens. Cheap on
 * purpose: the settings are cached 60 seconds server-side, and no Stripe
 * call is made (unlike /api/payouts/status).
 */
export async function GET() {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const [feeBps, minPaidPriceCents] = await Promise.all([getFeeBps(), getMinPaidPriceCents()])
  return NextResponse.json({
    feePercent: feeBps / 100,
    minPaidPriceCents,
  })
}
