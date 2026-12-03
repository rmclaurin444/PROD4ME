import type Stripe from 'stripe'
import { prisma } from './prisma.ts'

/**
 * Prompt 17, Part F: refunds.
 *
 * A refund is recorded once, whichever path sees it first: the admin Refund
 * button (POST /api/dev/payments/[id]/refund) or Stripe's `charge.refunded`
 * webhook (refunds made in the Stripe Dashboard). Recording it:
 *  - sets Payment.status = REFUNDED and refundedAt, which removes it from
 *    revenue, producer earnings, receipts and analytics (all of those count
 *    SUCCEEDED payments only);
 *  - deletes the License, so downloads stop and the purchase no longer counts
 *    for leaderboard points, license counts or the artist's library. The
 *    Payment row stays as the record of the sale and the refund;
 *  - for an exclusive license, puts the exclusive back on sale.
 */
export async function recordRefund(paymentId: string): Promise<{ recorded: boolean }> {
  return prisma.$transaction(async tx => {
    const claimed = await tx.payment.updateManyAndReturn({
      where: { id: paymentId, status: 'SUCCEEDED' },
      data: { status: 'REFUNDED', refundedAt: new Date() },
      select: { id: true, beatId: true, licenseType: true },
    })
    if (claimed.length === 0) return { recorded: false } // already refunded (or never paid)
    const payment = claimed[0]

    await tx.license.deleteMany({ where: { paymentId: payment.id } })
    if (payment.licenseType === 'EXCLUSIVE') {
      const otherExclusive = await tx.license.count({ where: { beatId: payment.beatId, licenseType: 'EXCLUSIVE' } })
      if (otherExclusive === 0) {
        await tx.beat.update({ where: { id: payment.beatId }, data: { exclusiveSold: false } })
      }
    }
    return { recorded: true }
  })
}

/**
 * Refund parameters for a payment. Destination charges (payments with a
 * producer) reverse the transfer and refund the application fee, so the
 * producer's share and PROD4ME's fee both go back to the buyer. Older,
 * platform-only payments have neither.
 */
export function refundParams(payment: {
  stripePaymentIntentId: string
  producerId: string | null
}): Stripe.RefundCreateParams {
  return {
    payment_intent: payment.stripePaymentIntentId,
    ...(payment.producerId ? { reverse_transfer: true, refund_application_fee: true } : {}),
  }
}
