import { NextResponse } from 'next/server'
import { getAppUrl } from '@/lib/app-url'
import { assertHttpsAppUrl, createOnboardingLink, ensureConnectedAccount } from '@/lib/payouts'
import { requirePayoutsProducer, stripeFailure } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payouts/onboard — producer only, verified email (Prompt 17).
 * Creates the producer's Accounts v2 connected account on first use, then
 * returns a single-use Stripe-hosted onboarding link ({ url }). Producers who
 * are already ACTIVE get an "update details" link instead.
 */
export async function POST() {
  const gate = await requirePayoutsProducer({ needStripe: true })
  if (gate instanceof NextResponse) return gate
  const { producer } = gate
  const stripe = gate.stripe!

  const appUrl = getAppUrl()
  const httpsError = assertHttpsAppUrl(appUrl)
  if (httpsError) return NextResponse.json({ error: httpsError }, { status: 409 })

  try {
    const accountId = await ensureConnectedAccount(stripe, producer)
    const url = await createOnboardingLink(stripe, accountId, appUrl, producer.payoutsStatus === 'ACTIVE')
    return NextResponse.json({ url })
  } catch (error) {
    return stripeFailure('Starting payout setup', error)
  }
}
