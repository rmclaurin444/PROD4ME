import { NextResponse } from 'next/server'
import { assertHttpsAppUrl, producerEarnings, syncPayoutsStatus } from '@/lib/payouts'
import { getAppUrl } from '@/lib/app-url'
import { getFeeBps, getMinPaidPriceCents } from '@/lib/platform-settings'
import { requirePayoutsProducer, stripeErrorSummary } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payouts/status — producer only (Prompt 17). Retrieves the
 * connected account from Stripe, maps it to payoutsStatus, saves it, and
 * returns it with the producer's earnings. Called when the dashboard or the
 * upload screen loads, and when the producer returns from onboarding. If
 * Stripe can't be reached, the saved status comes back with `stale: true`.
 */
export async function GET() {
  // allowUnverified: an unverified producer still gets the card, with
  // `blockers` telling them what to do first.
  const gate = await requirePayoutsProducer({ allowUnverified: true })
  if (gate instanceof NextResponse) return gate
  const { producer, stripe } = gate

  let status = producer.stripeAccountId ? producer.payoutsStatus : 'NOT_STARTED'
  let stale = false
  if (producer.stripeAccountId && stripe) {
    try {
      status = await syncPayoutsStatus(stripe, producer.stripeAccountId)
    } catch (error) {
      console.warn(`Payout status check failed: ${stripeErrorSummary(error)}`)
      stale = true
    }
  }

  // Everything that would make "Set up payouts" fail, known BEFORE the click.
  const appUrl = getAppUrl()
  const blockers: { code: string; message: string }[] = []
  if (!producer.emailVerified) {
    blockers.push({ code: 'EMAIL_UNVERIFIED', message: 'Verify your email first — we sent you a link.' })
  }
  if (!stripe) {
    blockers.push({ code: 'STRIPE_NOT_CONFIGURED', message: 'Payments are not configured on this server yet.' })
  }
  const urlProblem = assertHttpsAppUrl(appUrl)
  if (urlProblem) blockers.push({ code: 'APP_URL_NOT_HTTPS', message: urlProblem })

  return NextResponse.json({
    status,
    stale,
    stripeConfigured: Boolean(stripe),
    hasAccount: Boolean(producer.stripeAccountId),
    emailVerified: producer.emailVerified,
    blockers,
    canStart: blockers.length === 0,
    // Prompt 19: live fee rate (percent) + minimum paid price
    feePercent: (await getFeeBps()) / 100,
    minPaidPriceCents: await getMinPaidPriceCents(),
    earnings: await producerEarnings(producer.id),
  })
}
