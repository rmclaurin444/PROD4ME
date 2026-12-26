import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { sendEmail } from '../email.ts'
import { isStripeTestMode } from '../stripe.ts'
import { receiptEmail, type ReceiptDetails } from './receipt.ts'
import { saleNoticeEmail } from './sale.ts'
import { payoutFailedEmail } from './payout.ts'
import { freeClaimEmail } from './free-claim.ts'
import {
  exclusiveSoldEmail,
  newOfferEmail,
  offerAcceptedEmail,
  offerClosedEmail,
  offerCounteredEmail,
  type OfferEmailInput,
} from './offers.ts'
import type { EmailBody, LicenseKind } from './shared.ts'

/**
 * Transactional email dispatch (Prompt 15).
 *
 * Rules enforced here, in one place:
 *  - only users with `emailVerifiedAt` set get these emails
 *  - offer emails respect `User.emailOffers`, sale notices `User.emailSales`;
 *    receipts and free-claim confirmations are always sent
 *  - each email is sent ONCE: payments claim `receiptSentAt` /
 *    `saleNoticeSentAt` with a conditional update (null → now); everything
 *    else claims an `EmailLog` row (unique kind+refId+userId). A failed send
 *    releases the claim so a later retry (e.g. a Stripe redelivery) can send.
 *  - callers enqueue them as persistent jobs (`lib/jobs/queue.ts`)
 *    after their database change has committed, and a failed email never
 *    fails the webhook, the offer action, or the claim.
 */

type Recipient = {
  id: string
  email: string
  emailVerifiedAt: Date | null
}

/** Deliver one built email. Any failure throws a sanitized error (pg-boss
 *  stores job errors, so addresses and email content never enter them). */
async function deliver(to: Recipient, body: EmailBody): Promise<void> {
  try {
    await sendEmail({ to: to.email, ...body })
    // In development without an API key sendEmail returns { sent: false };
    // that is the expected console fallback, not a delivery failure.
  } catch {
    console.error(`Email delivery failed for user ${to.id}`)
    throw new Error(`Email delivery failed for user ${to.id}`)
  }
}

/** Build the body before a send-once claim exists; template errors are
 *  sanitized too because pg-boss stores thrown job errors. */
function buildEmail(
  kind: string,
  refId: string,
  recipientId: string,
  build: () => EmailBody,
): EmailBody {
  try {
    return build()
  } catch {
    console.error(`Email template failed (${kind} for ${refId}, user ${recipientId})`)
    throw new Error(`Email template failed (${kind} for ${refId}, user ${recipientId})`)
  }
}

/** Claims an EmailLog row, sends, and releases the claim if sending fails. */
async function sendOnce(
  kind: string,
  refId: string,
  to: Recipient,
  build: () => EmailBody,
): Promise<void> {
  if (!to.emailVerifiedAt) return
  // Build before claiming so a template error never leaves a stale claim.
  const body = buildEmail(kind, refId, to.id, build)
  try {
    await prisma.emailLog.create({ data: { kind, refId, userId: to.id } })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return // already sent
    throw error
  }
  try {
    await deliver(to, body)
  } catch (error) {
    await prisma.emailLog.deleteMany({ where: { kind, refId, userId: to.id } })
    throw error
  }
}

// ---- payments: purchase receipt + sale notification ------------------------

const paymentSelect = {
  id: true,
  stripeSessionId: true,
  status: true,
  amountCents: true,
  producerAmountCents: true,
  licenseType: true,
  offerId: true,
  createdAt: true,
  receiptSentAt: true,
  saleNoticeSentAt: true,
  beat: {
    select: {
      title: true,
      producer: { select: { id: true, name: true, email: true, emailVerifiedAt: true, emailSales: true } },
    },
  },
  artist: { select: { id: true, username: true, email: true, emailVerifiedAt: true } },
} satisfies Prisma.PaymentSelect

type PaymentForEmail = Prisma.PaymentGetPayload<{ select: typeof paymentSelect }>

/** A payment's own mode: Stripe test-mode Checkout Session ids start with
 *  `cs_test_` (falls back to the current key for unexpected ids). */
function paymentWasTestMode(stripeSessionId: string): boolean {
  if (stripeSessionId.startsWith('cs_test_')) return true
  if (stripeSessionId.startsWith('cs_live_')) return false
  return isStripeTestMode()
}

export function receiptDetailsFromPayment(payment: {
  id: string
  stripeSessionId: string
  createdAt: Date
  amountCents: number
  licenseType: LicenseKind
  offerId: string | null
  beat: { title: string; producer: { name: string } }
}): ReceiptDetails {
  return {
    receiptNumber: payment.id,
    date: payment.createdAt,
    beatTitle: payment.beat.title,
    producerName: payment.beat.producer.name,
    licenseType: payment.licenseType,
    amountCents: payment.amountCents,
    fromOffer: payment.offerId !== null,
    testMode: paymentWasTestMode(payment.stripeSessionId),
  }
}

/** Claims a Payment send-once marker atomically; true if this call owns it. */
async function claimPaymentMarker(paymentId: string, field: 'receiptSentAt' | 'saleNoticeSentAt') {
  const result = await prisma.payment.updateMany({
    where: { id: paymentId, status: 'SUCCEEDED', [field]: null },
    data: { [field]: new Date() },
  })
  return result.count === 1
}

async function releasePaymentMarker(paymentId: string, field: 'receiptSentAt' | 'saleNoticeSentAt') {
  await prisma.payment.updateMany({ where: { id: paymentId }, data: { [field]: null } })
}

/** Receipt → artist, sale notice → producer. Safe to call on every webhook
 *  delivery / success-page self-heal: each email sends once. */
export async function sendPaymentEmails(paymentId: string): Promise<void> {
  const payment: PaymentForEmail | null = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: paymentSelect,
  })
  if (!payment || payment.status !== 'SUCCEEDED') return

  const failures: Error[] = []

  // receipt: always on (a record of the transaction)
  if (payment.receiptSentAt === null && payment.artist.emailVerifiedAt) {
    let body: EmailBody | null = null
    try {
      // Build before claiming: a template error must leave receiptSentAt null.
      body = buildEmail('PAYMENT_RECEIPT', payment.id, payment.artist.id, () =>
        receiptEmail(receiptDetailsFromPayment(payment)),
      )
    } catch (error) {
      failures.push(error instanceof Error ? error : new Error('Email template failed'))
    }
    if (body && (await claimPaymentMarker(payment.id, 'receiptSentAt'))) {
      try {
        await deliver(payment.artist, body)
      } catch (error) {
        await releasePaymentMarker(payment.id, 'receiptSentAt')
        failures.push(error instanceof Error ? error : new Error('Email delivery failed'))
      }
    }
  }

  // sale notice: respects the producer's "Sales of my beats" toggle. It is
  // attempted even when the receipt failed.
  const producer = payment.beat.producer
  if (payment.saleNoticeSentAt === null && producer.emailVerifiedAt && producer.emailSales) {
    let body: EmailBody | null = null
    try {
      body = buildEmail('PAYMENT_SALE_NOTICE', payment.id, producer.id, () =>
        saleNoticeEmail({
          beatTitle: payment.beat.title,
          buyerUsername: payment.artist.username,
          licenseType: payment.licenseType,
          amountCents: payment.amountCents,
          producerAmountCents: payment.producerAmountCents,
          date: payment.createdAt,
          testMode: paymentWasTestMode(payment.stripeSessionId),
        }),
      )
    } catch (error) {
      failures.push(error instanceof Error ? error : new Error('Email template failed'))
    }
    if (body && (await claimPaymentMarker(payment.id, 'saleNoticeSentAt'))) {
      try {
        await deliver(producer, body)
      } catch (error) {
        await releasePaymentMarker(payment.id, 'saleNoticeSentAt')
        failures.push(error instanceof Error ? error : new Error('Email delivery failed'))
      }
    }
  }

  if (failures.length > 0) {
    throw new Error(`Payment emails failed for payment ${payment.id}: ${failures[0]!.message}`)
  }
}

// ---- payouts (Prompt 18) --------------------------------------------------

const payoutSelect = {
  id: true,
  amountCents: true,
  status: true,
  failureMessage: true,
  bankLast4: true,
  producer: { select: { id: true, email: true, emailVerifiedAt: true, emailSales: true } },
} satisfies Prisma.PayoutSelect

/** The payout-failed email, sent once per Payout row via the EmailLog key. */
export async function sendPayoutFailedEmail(payoutId: string): Promise<void> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId }, select: payoutSelect })
  if (!payout || payout.status !== 'FAILED') return
  const producer = payout.producer
  if (!producer.emailSales) return
  await sendOnce('PAYOUT_FAILED', payout.id, producer, () =>
    payoutFailedEmail({
      amountCents: payout.amountCents,
      reason: payout.failureMessage,
      bankLast4: payout.bankLast4,
      testMode: isStripeTestMode(),
    }),
  )
}

// ---- free claims ---------------------------------------------------------
export async function sendFreeClaimEmail(licenseId: string): Promise<void> {
  const license = await prisma.license.findUnique({
    where: { id: licenseId },
    select: {
      id: true,
      licenseType: true,
      createdAt: true,
      beat: { select: { title: true, producer: { select: { name: true } } } },
      artist: { select: { id: true, email: true, emailVerifiedAt: true } },
    },
  })
  if (!license) return
  await sendOnce('FREE_CLAIM', license.id, license.artist, () =>
    freeClaimEmail({
      beatTitle: license.beat.title,
      producerName: license.beat.producer.name,
      licenseType: license.licenseType,
      date: license.createdAt,
    }),
  )
}

// ---- offers --------------------------------------------------------------

const offerParty = { select: { id: true, email: true, name: true, username: true, emailVerifiedAt: true, emailOffers: true } }

const offerSelect = {
  id: true,
  beatId: true,
  licenseType: true,
  amountCents: true,
  counterAmountCents: true,
  agreedAmountCents: true,
  expiresAt: true,
  beat: { select: { title: true } },
  artist: offerParty,
  producer: offerParty,
} satisfies Prisma.OfferSelect

type OfferForEmail = Prisma.OfferGetPayload<{ select: typeof offerSelect }>

function offerInput(offer: OfferForEmail, amountCents: number): OfferEmailInput {
  return {
    beatId: offer.beatId,
    beatTitle: offer.beat.title,
    licenseType: offer.licenseType,
    artistUsername: offer.artist.username,
    producerName: offer.producer.name,
    amountCents,
    expiresAt: offer.expiresAt,
    testMode: isStripeTestMode(),
  }
}

/** The latest amount on the table: agreed, else countered, else offered. */
function latestAmount(offer: OfferForEmail): number {
  return offer.agreedAmountCents ?? offer.counterAmountCents ?? offer.amountCents
}

export type OfferEvent = 'NEW' | 'COUNTERED' | 'ACCEPTED' | 'DECLINED'

/**
 *  NEW       → producer  (artist made an offer)
 *  COUNTERED → artist    (only producers counter)
 *  ACCEPTED  → artist    (producer accepted: pay before the deadline)
 *  DECLINED  → artist    (producer declined; an artist declining a counter
 *                         is their own action, so no email is sent for it)
 */
export async function sendOfferEmail(event: OfferEvent, offerId: string): Promise<void> {
  const offer = await prisma.offer.findUnique({ where: { id: offerId }, select: offerSelect })
  if (!offer) return

  switch (event) {
    case 'NEW':
      if (!offer.producer.emailOffers) return
      return sendOnce('OFFER_NEW', offer.id, offer.producer, () =>
        newOfferEmail(offerInput(offer, offer.amountCents)),
      )
    case 'COUNTERED':
      if (!offer.artist.emailOffers || offer.counterAmountCents === null) return
      return sendOnce('OFFER_COUNTERED', offer.id, offer.artist, () =>
        offerCounteredEmail(offerInput(offer, offer.counterAmountCents!)),
      )
    case 'ACCEPTED':
      if (!offer.artist.emailOffers) return
      return sendOnce('OFFER_ACCEPTED', offer.id, offer.artist, () =>
        offerAcceptedEmail(offerInput(offer, latestAmount(offer))),
      )
    case 'DECLINED':
      if (!offer.artist.emailOffers) return
      return sendOnce('OFFER_DECLINED', offer.id, offer.artist, () =>
        offerClosedEmail(offerInput(offer, latestAmount(offer)), 'declined'),
      )
  }
}

async function sendToArtists(
  offerIds: string[],
  kind: string,
  build: (input: OfferEmailInput) => EmailBody
): Promise<void> {
  if (offerIds.length === 0) return
  const offers = await prisma.offer.findMany({ where: { id: { in: offerIds } }, select: offerSelect })
  const failures: Error[] = []
  for (const offer of offers) {
    if (!offer.artist.emailOffers) continue
    try {
      await sendOnce(kind, offer.id, offer.artist, () =>
        build(offerInput(offer, latestAmount(offer))),
      )
    } catch (error) {
      console.error(`Offer email ${kind} for offer ${offer.id} failed for user ${offer.artist.id}`)
      failures.push(error instanceof Error ? error : new Error('Email delivery failed'))
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `Offer emails failed for ${failures.length} recipient(s): ${failures[0]!.message}`,
    )
  }
}

/** Offers just moved to EXPIRED (lazy expiry or the hourly cron). */
export async function sendOfferExpiredEmails(offerIds: string[]): Promise<void> {
  await sendToArtists(offerIds, 'OFFER_EXPIRED', input => offerClosedEmail(input, 'expired'))
}

/** Open offers closed because the beat's exclusive license sold. */
export async function sendExclusiveSoldEmails(offerIds: string[]): Promise<void> {
  await sendToArtists(offerIds, 'EXCLUSIVE_SOLD', exclusiveSoldEmail)
}
