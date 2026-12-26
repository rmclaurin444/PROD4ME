/**
 * Read-only payment audit (scaling-fixes task 1).
 *
 * Lists:
 *  1. Beats that have more than one EXCLUSIVE license.
 *  2. FAILED / PENDING payments whose Stripe Checkout session is paid and
 *     whose charge is not fully refunded.
 *
 * The script never writes to Postgres or Stripe. A human decides on refunds.
 *
 * Run: node --env-file=.env --env-file=.env.local scripts/audit-past-payments.ts
 */
import type Stripe from 'stripe'
import { prisma } from '../lib/prisma.ts'
import { getStripe } from '../lib/stripe.ts'

type DuplicateExclusive = {
  beatId: string
  exclusiveCount: number
  licenseIds: string[]
}

type SuspectPayment = {
  paymentId: string
  status: string
  beatId: string
  artistId: string
  stripeSessionId: string
  stripePaymentIntentId: string | null
  amountCents: number
  sessionPaymentStatus: string
  chargeId: string | null
  chargeRefunded: boolean
  amountRefunded: number | null
  note: string | null
}

function chargeFromIntent(intent: Stripe.PaymentIntent | string | null | undefined): Stripe.Charge | null {
  if (!intent || typeof intent === 'string') return null
  const charge = intent.latest_charge
  if (!charge || typeof charge === 'string') return null
  return charge
}

async function resolveCharge(
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
): Promise<Stripe.Charge | null> {
  const expanded = chargeFromIntent(session.payment_intent)
  if (expanded) return expanded

  const intentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id ?? paymentIntentId
  if (!intentId) return null

  const intent = await stripe.paymentIntents.retrieve(intentId, {
    expand: ['latest_charge'],
  })
  return chargeFromIntent(intent)
}

async function main() {
  const duplicateExclusives = await prisma.$queryRaw<DuplicateExclusive[]>`
    SELECT l."beatId" AS "beatId",
           COUNT(*)::int AS "exclusiveCount",
           ARRAY_AGG(l.id ORDER BY l."createdAt" ASC, l.id ASC) AS "licenseIds"
    FROM "License" l
    WHERE l."licenseType" = 'EXCLUSIVE'
    GROUP BY l."beatId"
    HAVING COUNT(*) > 1
    ORDER BY l."beatId" ASC`

  const suspectRows = await prisma.payment.findMany({
    where: { status: { in: ['FAILED', 'PENDING'] } },
    select: {
      id: true,
      status: true,
      beatId: true,
      artistId: true,
      stripeSessionId: true,
      stripePaymentIntentId: true,
      amountCents: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })

  const stripe = getStripe()
  const suspectPayments: SuspectPayment[] = []

  for (const payment of suspectRows) {
    if (!stripe) {
      suspectPayments.push({
        paymentId: payment.id,
        status: payment.status,
        beatId: payment.beatId,
        artistId: payment.artistId,
        stripeSessionId: payment.stripeSessionId,
        stripePaymentIntentId: payment.stripePaymentIntentId,
        amountCents: payment.amountCents,
        sessionPaymentStatus: 'unknown',
        chargeId: null,
        chargeRefunded: false,
        amountRefunded: null,
        note: 'Stripe is not configured (STRIPE_SECRET_KEY unset)',
      })
      continue
    }

    try {
      const session = await stripe.checkout.sessions.retrieve(payment.stripeSessionId, {
        expand: ['payment_intent.latest_charge'],
      })
      if (session.payment_status !== 'paid') continue

      const charge = await resolveCharge(stripe, session, payment.stripePaymentIntentId)
      const computedRefunded = charge
        ? charge.refunded || charge.amount_refunded >= charge.amount
        : false
      if (computedRefunded) continue

      suspectPayments.push({
        paymentId: payment.id,
        status: payment.status,
        beatId: payment.beatId,
        artistId: payment.artistId,
        stripeSessionId: payment.stripeSessionId,
        stripePaymentIntentId:
          payment.stripePaymentIntentId ??
          (typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id ?? null),
        amountCents: payment.amountCents,
        sessionPaymentStatus: session.payment_status,
        chargeId: charge?.id ?? null,
        chargeRefunded: charge?.refunded ?? false,
        amountRefunded: charge?.amount_refunded ?? null,
        note: charge ? null : 'Paid session has no retrievable charge',
      })
    } catch (error) {
      suspectPayments.push({
        paymentId: payment.id,
        status: payment.status,
        beatId: payment.beatId,
        artistId: payment.artistId,
        stripeSessionId: payment.stripeSessionId,
        stripePaymentIntentId: payment.stripePaymentIntentId,
        amountCents: payment.amountCents,
        sessionPaymentStatus: 'lookup-failed',
        chargeId: null,
        chargeRefunded: false,
        amountRefunded: null,
        note: error instanceof Error ? error.message : String(error),
      })
    }
  }

  console.log('Duplicate EXCLUSIVE licenses:')
  if (duplicateExclusives.length === 0) {
    console.log('  (none)')
  } else {
    for (const row of duplicateExclusives) {
      console.log(
        `  beat ${row.beatId}: ${row.exclusiveCount} EXCLUSIVE licenses (${row.licenseIds.join(', ')})`,
      )
    }
  }

  console.log('\nFAILED/PENDING payments with a paid, not-fully-refunded Stripe charge:')
  if (suspectPayments.length === 0) {
    console.log('  (none)')
  } else {
    for (const row of suspectPayments) {
      const details = [
        `payment ${row.paymentId}`,
        `status=${row.status}`,
        `session=${row.stripeSessionId}`,
        `intent=${row.stripePaymentIntentId ?? 'null'}`,
        `charge=${row.chargeId ?? 'null'}`,
        `amount=${row.amountCents}`,
        `refunded=${row.amountRefunded ?? 'unknown'}`,
      ]
      if (row.note) details.push(`note=${row.note}`)
      console.log(`  ${details.join(' ')}`)
    }
  }

  console.log(
    `\nSummary: ${duplicateExclusives.length} duplicate beat(s), ${suspectPayments.length} suspect payment(s). No writes performed.`,
  )
}

main()
  .catch(error => {
    console.error('Audit failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
