import { NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { requirePayoutsProducer, stripeErrorSummary } from '@/lib/payouts-route'
import {
  createProducerPayout,
  MIN_CASHOUT_CENTS,
  instantPayoutsEnabled,
  retrieveBankAccount,
  retrieveStripeBalance,
  savePayout,
} from '@/lib/payouts'
import { isStripeTestMode } from '@/lib/stripe'

export const dynamic = 'force-dynamic'

const RATE_LIMIT = 5
const RATE_WINDOW_MS = 60 * 60 * 1000

/**
 * POST /api/payouts/cash-out — { amountCents?, method? } (Prompt 18, B3).
 *
 * Only on the MANUAL schedule (a payout can't be created while the account
 * is on an automatic one — Stripe refuses it). Defaults to the full
 * available balance; minimum $1.00; the amount is re-checked against a FRESH
 * Stripe balance, never the 30-second cache. Rate-limited to 5 attempts per
 * hour per producer (Postgres limiter, Prompt 14).
 *
 * With INSTANT_PAYOUTS_ENABLED=1, `{ method: 'instant' }` pays out to an
 * instant-eligible bank account or debit card from `instant_available` —
 * the UI shows Stripe's instant payout fee before confirming.
 */
export async function POST(request: Request) {
  const gate = await requirePayoutsProducer({ needStripe: true, needActive: true })
  if (gate instanceof NextResponse) return gate
  const { producer, stripe } = gate
  const stripeAccountId = producer.stripeAccountId!

  if (producer.payoutSchedule !== 'MANUAL') {
    return NextResponse.json(
      { error: 'Cash out is only available on the Manual (I’ll cash out) schedule. Switch your payout schedule first.' },
      { status: 409 }
    )
  }

  const limit = await checkRateLimit(`cashout:${producer.id}`, RATE_LIMIT, RATE_WINDOW_MS)
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Too many cash-out attempts. Try again in ${limit.retryAfterSec} seconds.` },
      { status: 429, headers: { 'retry-after': String(limit.retryAfterSec) } }
    )
  }

  let body: { amountCents?: unknown; method?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  const amount = body.amountCents
  if (amount !== undefined && (typeof amount !== 'number' || !Number.isInteger(amount))) {
    return NextResponse.json({ error: 'amountCents must be an integer number of cents' }, { status: 400 })
  }
  const method = body.method === 'instant' ? ('INSTANT' as const) : ('STANDARD' as const)
  if (body.method !== undefined && body.method !== 'standard' && body.method !== 'instant') {
    return NextResponse.json({ error: 'method must be standard or instant' }, { status: 400 })
  }
  if (method === 'INSTANT' && !instantPayoutsEnabled()) {
    return NextResponse.json({ error: 'Instant payouts are not available' }, { status: 400 })
  }

  try {
    // fresh balance — the cache can be up to 30 seconds stale
    const balance = await retrieveStripeBalance(stripe!, stripeAccountId)

    if (balance.availableCents < 0) {
      return NextResponse.json(
        {
          error: 'Your balance is negative from a refund. Cash out is blocked until your next sales cover it.',
        },
        { status: 409 }
      )
    }
    if (balance.availableCents < MIN_CASHOUT_CENTS) {
      return NextResponse.json(
        { error: 'Nothing is available to cash out yet. Recent sales clear after a few days.' },
        { status: 400 }
      )
    }

    const amountCents = amount ?? balance.availableCents
    if (amountCents < MIN_CASHOUT_CENTS) {
      return NextResponse.json({ error: 'The minimum cash-out is $1.00.' }, { status: 400 })
    }
    if (amountCents > balance.availableCents) {
      return NextResponse.json({ error: 'The amount is more than your available balance.' }, { status: 400 })
    }

    const bank = await retrieveBankAccount(stripe!, stripeAccountId)
    if (method === 'INSTANT') {
      if (!bank?.instantEligible) {
        return NextResponse.json(
          { error: 'Your bank account doesn’t support instant payouts. Cash out standard instead.' },
          { status: 400 }
        )
      }
      if (balance.instantAvailableCents === null || amountCents > balance.instantAvailableCents) {
        return NextResponse.json(
          { error: 'The amount is more than what’s available for an instant payout.' },
          { status: 400 }
        )
      }
    } else if (!bank) {
      return NextResponse.json({ error: 'Add a bank account to get paid.' }, { status: 409 })
    }

    // The idempotency key makes Stripe treat a retried request (network
    // error, timeout, double send) as the same payout, so money can't move
    // twice for one confirmed attempt.
    const payout = await createProducerPayout(stripe!, stripeAccountId, amountCents, {
      method,
      idempotencyKey: `cashout-${producer.id}-${crypto.randomUUID()}`,
    })
    const saved = await savePayout(producer.id, payout, bank?.last4 ?? null)

    console.info(
      `Cash out: producer ${producer.id} payout ${payout.id} ${(amountCents / 100).toFixed(2)} USD ${method.toLowerCase()}${isStripeTestMode() ? ' (test mode)' : ''}`
    )
    return NextResponse.json({
      payout: {
        id: saved.id,
        stripePayoutId: saved.stripePayoutId,
        amountCents: saved.amountCents,
        currency: saved.currency,
        method: saved.method,
        status: saved.status,
        arrivalDate: saved.arrivalDate?.toISOString() ?? null,
      },
    })
  } catch (error) {
    console.error(`Cash out failed for producer ${producer.id}: ${stripeErrorSummary(error)}`)
    const err = error as { type?: string; message?: string }
    // Stripe refuses the payout itself (schedule not manual, too much, bank
    // ineligible) — pass its message through so the producer sees the reason
    if (err.type === 'StripeInvalidRequestError') {
      return NextResponse.json({ error: err.message ?? 'Stripe refused the payout' }, { status: 400 })
    }
    return NextResponse.json({ error: 'Cash out failed. Try again in a moment.' }, { status: 502 })
  }
}
