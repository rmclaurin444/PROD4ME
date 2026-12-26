import { Prisma } from '@prisma/client'
import type Stripe from 'stripe'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { WAITING_OFFER_STATUSES } from '@/lib/offers'
import { recordEngagementEvent } from '@/lib/recommendations/record.ts'
import { enqueueEmailJob, enqueueRefundRetry } from '@/lib/jobs/queue'
import { refundParams } from '@/lib/refunds'

export class UnpurchaseableError extends Error {}

type CheckoutSessionLike = Pick<Stripe.Checkout.Session, 'id' | 'payment_status' | 'payment_intent' | 'metadata'> & {
  amount_total?: number | null
}

function paymentIntentId(intent: Stripe.Checkout.Session['payment_intent']): string | null {
  if (typeof intent === 'string') return intent
  return intent?.id ?? null
}

/**
 * Gives the buyer their money back for a paid session that could not be
 * fulfilled. The payment is parked as FAILED first, so if Stripe rejects the
 * refund (or the process dies) the redelivered webhook lands here again.
 * `retry: true` tells the webhook to answer with an error so Stripe redelivers.
 */
async function refundUnfulfilled(
  payment: { id: string; producerId: string | null },
  intentId: string | null,
  reason: string,
  opts: { scheduleRetry?: boolean } = {},
) {
  // never step over a payment that was fulfilled or refunded in the meantime
  const parked = await prisma.payment.updateMany({
    where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
    data: { status: 'FAILED', ...(intentId ? { stripePaymentIntentId: intentId } : {}) },
  })
  if (parked.count === 0) return { handled: true, idempotent: true }

  try {
    const stripe = getStripe()
    if (!stripe || !intentId) throw new Error('No Stripe client or payment intent to refund')
    // No fixed idempotency key: Stripe replays the stored result for a repeated
    // key, failures included, which would defeat the retry. A full refund can
    // only succeed once per payment intent anyway.
    await stripe.refunds.create(
      refundParams({ stripePaymentIntentId: intentId, producerId: payment.producerId }),
    )
  } catch (error) {
    if ((error as { code?: string }).code !== 'charge_already_refunded') {
      console.error(`Refund failed for payment ${payment.id}:`, error)
      if (opts.scheduleRetry !== false) {
        await enqueueRefundRetry(payment.id).catch(queueError =>
          console.error(`Refund retry enqueue failed for payment ${payment.id}:`, queueError),
        )
      }
      return { handled: true, refunded: false, retry: true, reason }
    }
  }

  await prisma.payment.updateMany({
    where: { id: payment.id, status: 'FAILED' },
    data: { status: 'REFUNDED', refundedAt: new Date() },
  })
  return { handled: true, refunded: true, reason }
}

export async function finalizeCheckoutSession(session: CheckoutSessionLike) {
  const metadata = session.metadata ?? {}
  const paymentId = metadata.paymentId
  if (!paymentId) return { handled: false, reason: 'missing-metadata' }

  const payment = await prisma.payment.findUnique({ where: { id: paymentId } })
  if (!payment || payment.stripeSessionId !== session.id) {
    return { handled: false, reason: 'payment-not-found' }
  }

  if (payment.status === 'SUCCEEDED') {
    // redelivered webhook / success-page self-heal: re-queues any email that
    // didn't go out the first time (each one still sends only once)
    await enqueueEmailJob({ type: 'payment', paymentId: payment.id }).catch(error =>
      console.error('Payment email enqueue failed:', error),
    )
    return { handled: true, idempotent: true }
  }
  // Paid, but parked as FAILED: an earlier refund didn't go through, or the
  // session was replaced while the buyer was paying. Either way they are owed.
  if (payment.status === 'FAILED' && session.payment_status === 'paid') {
    return refundUnfulfilled(
      payment,
      paymentIntentId(session.payment_intent) ?? payment.stripePaymentIntentId,
      'Payment could not be fulfilled',
    )
  }
  if (payment.status !== 'PENDING') {
    return { handled: false, reason: `payment-already-${payment.status.toLowerCase()}` }
  }

  const intentId = paymentIntentId(session.payment_intent)

  try {
    /** open offers closed because this purchase sold the exclusive */
    let closedByExclusive: string[] = []
    const claimed = await prisma.$transaction(async tx => {
      // Conditional updates, not read-then-write: the row lock makes a
      // simultaneous finalization wait, then match zero rows.
      const paid = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: 'SUCCEEDED', stripePaymentIntentId: intentId },
      })
      if (paid.count === 0) return false // the webhook and success page raced

      if (payment.licenseType === 'EXCLUSIVE') {
        const sold = await tx.beat.updateMany({
          where: { id: payment.beatId, exclusiveSold: false },
          data: { exclusiveSold: true },
        })
        if (sold.count === 0) throw new UnpurchaseableError('Exclusive license already sold')
      }

      try {
        await tx.license.create({
          data: {
            beatId: payment.beatId,
            artistId: payment.artistId,
            licenseType: payment.licenseType,
            pricePaidCents: payment.amountCents,
            paymentId: payment.id,
            offerId: payment.offerId,
          },
        })
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          // The artist already owns this license (paid twice for the same
          // type). A failed statement aborts the whole Postgres transaction,
          // so roll back and refund the second payment.
          throw new UnpurchaseableError('License already owned')
        }
        throw error
      }

      if (payment.offerId) {
        await tx.offer.updateMany({
          where: { id: payment.offerId, status: { in: [...WAITING_OFFER_STATUSES] } },
          data: { status: 'PAID', expiresAt: null },
        })
      }

      if (payment.licenseType === 'EXCLUSIVE') {
        const closed = await tx.offer.updateManyAndReturn({
          where: {
            beatId: payment.beatId,
            id: { not: payment.offerId ?? '' },
            status: { in: [...WAITING_OFFER_STATUSES] },
          },
          data: { status: 'DECLINED', expiresAt: null },
          select: { id: true },
        })
        closedByExclusive = closed.map(offer => offer.id)
      }
      return true
    })
    if (!claimed) return { handled: true, idempotent: true }

    // Prompt 15: emails go through the persistent job queue after the
    // transaction commits and never affect the result (receipt + sale notice
    // send once, even on redelivery)
    await enqueueEmailJob({ type: 'payment', paymentId: payment.id }).catch(error =>
      console.error('Payment email enqueue failed:', error),
    )
    if (closedByExclusive.length > 0) {
      const ids = closedByExclusive
      await enqueueEmailJob({ type: 'exclusive-sold', offerIds: ids }).catch(error =>
        console.error('Exclusive-sold email enqueue failed:', error),
      )
    }

    // engagement: library addition, recorded server-side so it also covers
    // grants delivered through the webhook while the artist is away.
    void recordEngagementEvent(payment.artistId, payment.beatId, 'BUY').catch(err =>
      console.warn('BUY event record failed', err)
    )
    return { handled: true }
  } catch (error) {
    if (error instanceof UnpurchaseableError) return refundUnfulfilled(payment, intentId, error.message)
    throw error
  }
}

/**
 * Worker-side retry for a refund that Stripe redeliveries stopped retrying.
 * Reuses refundUnfulfilled; throws when Stripe still refuses so pg-boss
 * retries with backoff. When retries are exhausted the worker alerts.
 */
export async function retryRefundPayment(
  paymentId: string,
): Promise<{ done: boolean; retry?: boolean; reason?: string }> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } })
  if (!payment) return { done: true }
  if (payment.status === 'REFUNDED' || payment.status === 'SUCCEEDED') {
    return { done: true }
  }

  let intentId = payment.stripePaymentIntentId
  if (!intentId) {
    const stripe = getStripe()
    if (stripe) {
      const session = await stripe.checkout.sessions.retrieve(payment.stripeSessionId)
      intentId =
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id ?? null
    }
  }

  const result = await refundUnfulfilled(payment, intentId, 'Refund retry', {
    scheduleRetry: false,
  })
  if (result.retry) {
    throw new Error(`Refund still failing for payment ${paymentId}`)
  }
  return { done: true }
}
