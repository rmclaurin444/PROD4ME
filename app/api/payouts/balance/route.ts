import { NextResponse } from 'next/server'
import { requirePayoutsProducer, stripeFailure, stripeErrorSummary } from '@/lib/payouts-route'
import {
  instantPayoutsEnabled,
  retrieveBankAccount,
  retrieveStripeBalanceCached,
} from '@/lib/payouts'
import { isStripeTestMode } from '@/lib/stripe'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payouts/balance — the producer's Stripe balance, payout schedule,
 * and default bank account summary (Prompt 18, Part B1). Producer only, with
 * active payouts (409 otherwise). Bank details are only ever Stripe's
 * summary: bank name, last 4 digits, currency, status — never numbers.
 *
 * The Stripe balance call is cached for 30 seconds per producer; schedule and
 * bank changes in other routes invalidate it.
 */
export async function GET() {
  const gate = await requirePayoutsProducer({ needStripe: true, needActive: true })
  if (gate instanceof NextResponse) return gate
  const { producer, stripe } = gate
  const stripeAccountId = producer.stripeAccountId!

  try {
    const [balance, schedule, bank] = await Promise.all([
      retrieveStripeBalanceCached(stripe!, producer.id, stripeAccountId),
      // the saved schedule is the source of truth; Stripe's is only consulted
      // by PATCH (which refreshes the DB row)
      Promise.resolve(producer.payoutSchedule),
      retrieveBankAccount(stripe!, stripeAccountId),
    ])

    return NextResponse.json({
      availableCents: balance.availableCents,
      pendingCents: balance.pendingCents,
      instantAvailableCents: balance.instantAvailableCents,
      payoutSchedule: schedule,
      bank,
      instantPayoutsEnabled: instantPayoutsEnabled(),
      testMode: isStripeTestMode(),
    })
  } catch (error) {
    console.error(`Payout balance failed: ${stripeErrorSummary(error)}`)
    return stripeFailure('Balance check', error)
  }
}
