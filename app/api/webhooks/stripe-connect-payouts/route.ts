import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { retrieveBankAccount, savePayout, invalidateBalanceCache } from '@/lib/payouts'
import { stripeErrorSummary } from '@/lib/payouts-route'
import { enqueueEmailJob } from '@/lib/jobs/queue'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/webhooks/stripe-connect-payouts — the payout event destination
 * (Prompt 18, Part C), separate from the payment webhook
 * (/api/webhooks/stripe) and the Accounts v2 thin-event destination
 * (/api/webhooks/stripe-connect), each with its own secret.
 *
 * Payouts don't trigger v2 events — Stripe docs: "Regardless of the Accounts
 * API version that you use, payouts trigger only the v1 events described
 * here." So this is a CLASSIC event destination with the scope "Connected
 * accounts", receiving full v1 events (payout.created / updated / paid /
 * failed / canceled) and verified with stripe.webhooks.constructEventAsync.
 *
 * Webhooks don't move money — they report it. Each event finds the producer
 * by the event's connected account ID and upserts their Payout row (idempotent
 * on stripePayoutId), which also covers automatic payouts the app didn't
 * start. Deliveries that arrive twice simply re-apply the same state, and the
 * failure email sends once through the EmailLog unique key.
 *
 * Subscribed events (DEPLOY.md, Stripe Connect):
 *   payout.created, payout.updated, payout.paid, payout.failed, payout.canceled
 */

const PAYOUT_EVENTS = new Set([
  'payout.created',
  'payout.updated',
  'payout.paid',
  'payout.failed',
  'payout.canceled',
])

/** Webhook payloads are full v1 events; only what this handler reads is typed. */
type PayoutEvent = {
  id?: string
  type?: string
  account?: string | null
  data?: { object?: { id?: string } & Record<string, unknown> }
}

export async function POST(request: Request) {
  const stripe = getStripe()
  const secret = process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET
  if (!stripe || !secret) {
    return NextResponse.json(
      { error: 'Payout webhook is not configured (STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET / STRIPE_SECRET_KEY).' },
      { status: 500 }
    )
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })

  let event: PayoutEvent
  try {
    event = (await stripe.webhooks.constructEventAsync(
      await request.text(),
      signature,
      secret
    )) as unknown as PayoutEvent
  } catch (error) {
    console.error(`Payout webhook signature verification failed: ${stripeErrorSummary(error)}`)
    return NextResponse.json({ error: 'Webhook signature verification failed' }, { status: 400 })
  }

  const type = event.type ?? ''
  const payout = event.data?.object
  if (!PAYOUT_EVENTS.has(type) || !payout?.id) {
    // unrelated events: acknowledge
    return NextResponse.json({ received: true })
  }

  const account = event.account
  if (!account) return NextResponse.json({ received: true, ignored: 'no-account' })

  const producer = await prisma.user.findUnique({
    where: { stripeAccountId: account },
    select: { id: true, stripeAccountId: true },
  })
  if (!producer) return NextResponse.json({ received: true, ignored: 'unknown-account' })

  try {
    const saved = await savePayout(producer.id, payout as never, null)
    invalidateBalanceCache(producer.id)

    // The bank's last 4 digits make the "ending in 1234" notification useful;
    // fetch the summary only once per failure/paid event when it's missing.
    if (!saved.bankLast4 && (saved.status === 'PAID' || saved.status === 'FAILED')) {
      try {
        const bank = await retrieveBankAccount(stripe, account)
        if (bank?.last4) {
          await prisma.payout.update({ where: { id: saved.id }, data: { bankLast4: bank.last4 } })
          saved.bankLast4 = bank.last4
        }
      } catch {
        // cosmetic only — the notification just omits the digits
      }
    }

    if (saved.status === 'FAILED') {
      // A failed payout disables the external account involved (Stripe docs),
      // so the bank needs attention before anything else pays out.
      await prisma.user.updateMany({
        where: { stripeAccountId: account },
        data: { payoutsStatus: 'ACTION_REQUIRED' },
      })
      invalidateBalanceCache(producer.id)
      // email once per payout (EmailLog unique key), queued persistently
      await enqueueEmailJob({ type: 'payout-failed', payoutId: saved.id }).catch(error =>
        console.error('Payout failed email enqueue failed:', error),
      )
    }

    return NextResponse.json({ received: true, status: saved.status })
  } catch (error) {
    // a 500 makes Stripe retry the delivery later
    console.error(`Payout webhook handling failed (${type}, payout ${payout.id}): ${stripeErrorSummary(error)}`)
    return NextResponse.json({ error: 'Payout webhook failed' }, { status: 500 })
  }
}
