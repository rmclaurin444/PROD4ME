import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import type { PayoutsStatus, PayoutSchedule } from '@prisma/client'
import { requireVerifiedUser, requireVerifiedUserStrict } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { getStripe, stripeConfigError } from '@/lib/stripe'

export type PayoutsProducer = {
  id: string
  email: string
  username: string
  stripeAccountId: string | null
  payoutsStatus: PayoutsStatus
  payoutSchedule: PayoutSchedule
  /** Whether the producer's email is verified (needed before onboarding). */
  emailVerified: boolean
}

/** 403 message for payout routes — "to purchase" is wrong in this context. */
export const VERIFY_EMAIL_FOR_PAYOUTS = 'Verify your email before setting up payouts'

/**
 * Shared gate for /api/payouts/*: a logged-in PRODUCER with a verified email
 * (and, when `needStripe`, Stripe configured). Returns a response to send on
 * failure.
 *
 * `needActive` additionally requires a connected account with payoutsStatus
 * ACTIVE — the Prompt 18 balance/schedule/cash-out routes. Otherwise the
 * response is a 409 the dashboard answers with the onboarding button.
 *
 * `allowUnverified` lets a producer with an unverified email through, with
 * `producer.emailVerified` false. GET /api/payouts/status uses it so the
 * dashboard can render the payouts card and say what's missing — a bare 403
 * there left the card showing an error with no way forward.
 */
export async function requirePayoutsProducer(
  opts: { needStripe?: boolean; needActive?: boolean; allowUnverified?: boolean } = {}
): Promise<NextResponse | { producer: PayoutsProducer; stripe: Stripe | null }> {
  const session = opts.allowUnverified ? await requireVerifiedUser() : await requireVerifiedUserStrict(VERIFY_EMAIL_FOR_PAYOUTS)
  if (session instanceof NextResponse) return session
  if (session.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can set up payouts' }, { status: 403 })
  }
  const row = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      username: true,
      stripeAccountId: true,
      payoutsStatus: true,
      payoutSchedule: true,
      emailVerifiedAt: true,
    },
  })
  if (!row) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { emailVerifiedAt, ...rest } = row
  const producer: PayoutsProducer = { ...rest, emailVerified: emailVerifiedAt !== null }

  if (opts.needActive) {
    if (!producer.stripeAccountId || producer.payoutsStatus !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Set up payouts before managing your balance', payoutsStatus: producer.payoutsStatus },
        { status: 409 }
      )
    }
  }

  const stripe = getStripe()
  if (opts.needStripe && !stripe) {
    return NextResponse.json({ error: stripeConfigError() ?? 'Stripe is not available' }, { status: 503 })
  }
  return { producer, stripe }
}

/** Short, detail-free summary of a Stripe error for logs. */
export function stripeErrorSummary(error: unknown): string {
  const err = error as { type?: string; code?: string; message?: string }
  return [err.type ?? 'error', err.code, err.message].filter(Boolean).join(' ')
}

/** Logs a Stripe error and returns a short message for the client. */
export function stripeFailure(context: string, error: unknown, status = 502): NextResponse {
  console.error(`${context} failed: ${stripeErrorSummary(error)}`)
  return NextResponse.json({ error: `${context} failed. Try again in a moment.` }, { status })
}
