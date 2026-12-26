import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/admin'
import { devPanelEnabled } from '@/lib/dev-seed'
import { prisma } from '@/lib/prisma'
import { getStripe, stripeConfigError } from '@/lib/stripe'
import { recordRefund, refundParams } from '@/lib/refunds'
import { stripeErrorSummary } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dev/payments/[id]/refund — admin only, testing-only (DEV_PANEL=1)
 * (Prompt 17). Refunds the payment in full through Stripe. For destination
 * charges it also reverses the transfer and refunds the application fee, so
 * both the producer's share and PROD4ME's fee go back to the buyer. Then the
 * refund is recorded (status REFUNDED, refundedAt, license removed so
 * downloads stop). The charge.refunded webhook records the same refund; the
 * second one to arrive is a no-op.
 */
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!devPanelEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isAdmin(session.user.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const stripe = getStripe()
  if (!stripe) return NextResponse.json({ error: stripeConfigError() ?? 'Stripe is not available' }, { status: 503 })

  const { id } = await ctx.params
  const payment = await prisma.payment.findUnique({
    where: { id },
    select: { id: true, status: true, stripePaymentIntentId: true, producerId: true },
  })
  if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 })
  if (payment.status === 'REFUNDED') return NextResponse.json({ refunded: true, alreadyRefunded: true })
  if (payment.status !== 'SUCCEEDED') {
    return NextResponse.json({ error: `Only paid payments can be refunded (this one is ${payment.status})` }, { status: 409 })
  }
  if (!payment.stripePaymentIntentId) {
    return NextResponse.json({ error: 'This payment has no Stripe charge to refund' }, { status: 409 })
  }

  try {
    await stripe.refunds.create(
      refundParams({ stripePaymentIntentId: payment.stripePaymentIntentId, producerId: payment.producerId }),
      { idempotencyKey: `refund_${payment.id}` }
    )
  } catch (error) {
    const err = error as { code?: string; message?: string }
    // already refunded in the Dashboard: record it here too
    if (err.code !== 'charge_already_refunded') {
      console.error(`Admin refund failed for payment ${payment.id}: ${stripeErrorSummary(error)}`)
      return NextResponse.json({ error: err.message ?? 'Stripe refund failed' }, { status: 502 })
    }
  }

  await recordRefund(payment.id)
  return NextResponse.json({ refunded: true })
}
