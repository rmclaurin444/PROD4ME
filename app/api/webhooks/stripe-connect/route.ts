import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { syncPayoutsStatus } from '@/lib/payouts'
import { stripeErrorSummary } from '@/lib/payouts-route'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * POST /api/webhooks/stripe-connect — Stripe Connect event destination
 * (Prompt 17), separate from the payment webhook (/api/webhooks/stripe) and
 * signed with its own secret, STRIPE_CONNECT_WEBHOOK_SECRET.
 *
 * Receives Accounts v2 "thin" events, which carry only the event type and
 * the related account ID. For any account event, the account is fetched
 * fresh from Stripe and its payout status saved — so the order or
 * duplication of events doesn't matter.
 *
 * Subscribed events (DEPLOY.md, Stripe Connect):
 *   v2.core.account[requirements].updated
 *   v2.core.account[configuration.recipient].capability_status_updated
 *   v2.core.account.updated, v2.core.account.closed (optional)
 */
export async function POST(request: Request) {
  const stripe = getStripe()
  const secret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET
  if (!stripe || !secret) {
    return NextResponse.json(
      { error: 'Stripe Connect webhook is not configured (STRIPE_CONNECT_WEBHOOK_SECRET / STRIPE_SECRET_KEY).' },
      { status: 500 }
    )
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })

  let notification: { type: string; related_object?: { id?: string; type?: string } | null }
  try {
    notification = stripe.parseEventNotification(await request.text(), signature, secret)
  } catch (error) {
    console.error(`Connect webhook signature verification failed: ${stripeErrorSummary(error)}`)
    return NextResponse.json({ error: 'Webhook signature verification failed' }, { status: 400 })
  }

  const related = notification.related_object
  if (!notification.type.startsWith('v2.core.account') || related?.type !== 'v2.core.account' || !related.id) {
    // pings and unrelated events: acknowledge
    return NextResponse.json({ received: true })
  }

  const known = await prisma.user.findFirst({ where: { stripeAccountId: related.id }, select: { id: true } })
  if (!known) return NextResponse.json({ received: true, ignored: 'unknown-account' })

  try {
    const status = await syncPayoutsStatus(stripe, related.id)
    return NextResponse.json({ received: true, status })
  } catch (error) {
    // a 500 makes Stripe retry the delivery later
    console.error(`Connect webhook account sync failed: ${stripeErrorSummary(error)}`)
    return NextResponse.json({ error: 'Account sync failed' }, { status: 500 })
  }
}
