import { NextResponse } from 'next/server'
import { producerEarnings, platformFeePercent, syncPayoutsStatus } from '@/lib/payouts'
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
  const gate = await requirePayoutsProducer()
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

  return NextResponse.json({
    status,
    stale,
    stripeConfigured: Boolean(stripe),
    hasAccount: Boolean(producer.stripeAccountId),
    feePercent: platformFeePercent(),
    earnings: await producerEarnings(producer.id),
  })
}
