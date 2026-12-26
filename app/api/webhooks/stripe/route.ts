import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getStripe, stripeConfigError } from '@/lib/stripe'
import { finalizeCheckoutSession } from '@/lib/finalize'
import { recordRefund } from '@/lib/refunds'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const stripe = getStripe()
  const configError = stripeConfigError()
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!stripe || configError || !webhookSecret) {
    return NextResponse.json(
      { error: 'Stripe webhook is not configured (STRIPE_WEBHOOK_SECRET / STRIPE_SECRET_KEY in .env.local).' },
      { status: 500 }
    )
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature header' }, { status: 400 })
  }

  let event: import('stripe').Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), signature, webhookSecret)
  } catch (error) {
    console.error('Webhook signature verification failed:', error)
    return NextResponse.json({ error: 'Webhook signature verification failed' }, { status: 400 })
  }

  switch (event.type) {
    case 'checkout.session.completed': {
      const checkoutSession = event.data.object
      const result = await finalizeCheckoutSession(checkoutSession)
      if (!result.handled) console.warn('checkout.session.completed ignored:', result)
      // the buyer is still owed a refund: a non-2xx makes Stripe redeliver
      if ('retry' in result && result.retry) {
        return NextResponse.json({ error: 'Refund pending, retry' }, { status: 500 })
      }
      break
    }
    case 'checkout.session.expired': {
      // a lapsed session: mark its pending payment FAILED so "Pay now" can re-issue
      await prisma.payment.updateMany({
        where: { stripeSessionId: event.data.object.id, status: 'PENDING' },
        data: { status: 'FAILED' },
      })
      break
    }
    case 'charge.refunded': {
      // Prompt 17: refunds made in the Stripe Dashboard (or by the admin
      // Refund button) are recorded the same way. Only full refunds revoke
      // the license; partial refunds are left to the admin.
      const charge = event.data.object
      const intentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
      if (!intentId) break
      if (!charge.refunded) {
        console.warn(`charge.refunded: partial refund on ${intentId} not recorded`)
        break
      }
      const payment = await prisma.payment.findFirst({
        where: { stripePaymentIntentId: intentId },
        select: { id: true },
      })
      if (payment) await recordRefund(payment.id)
      break
    }
    default:
      break
  }

  return NextResponse.json({ received: true })
}
