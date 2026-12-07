import { NextResponse } from 'next/server'
import { getAppUrl } from '@/lib/app-url'
import { assertHttpsAppUrl, createOnboardingLink, ensureConnectedAccount, onboardingUrlHelp } from '@/lib/payouts'
import { requirePayoutsProducer, stripeErrorSummary, stripeFailure } from '@/lib/payouts-route'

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
    console.info('[payouts/onboard] ensuring connected account…')
    const accountId = await ensureConnectedAccount(stripe, producer)
    console.info(`[payouts/onboard] account ${accountId} — creating onboarding link…`)
    const url = await createOnboardingLink(stripe, accountId, appUrl, producer.payoutsStatus === 'ACTIVE')
    console.info('[payouts/onboard] link created — redirecting producer to Stripe')
    return NextResponse.json({ url })
  } catch (error) {
    // A rejected return URL is a configuration problem, not a transient one:
    // say what to change instead of "try again in a moment".
    const help = onboardingUrlHelp(error, appUrl)
    if (help) {
      console.error(`Starting payout setup failed: ${stripeErrorSummary(error)}`)
      return NextResponse.json({ error: help }, { status: 409 })
    }
    return stripeFailure('Starting payout setup', error)
  }
}
