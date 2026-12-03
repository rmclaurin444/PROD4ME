import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import type { PayoutsStatus } from '@prisma/client'
import { requireVerifiedUserStrict } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { getStripe, stripeConfigError } from '@/lib/stripe'

export type PayoutsProducer = {
  id: string
  email: string
  username: string
  stripeAccountId: string | null
  payoutsStatus: PayoutsStatus
}

/**
 * Shared gate for /api/payouts/*: a logged-in PRODUCER with a verified email
 * (and, when `needStripe`, Stripe configured). Returns a response to send on
 * failure.
 */
export async function requirePayoutsProducer(
  opts: { needStripe?: boolean } = {}
): Promise<NextResponse | { producer: PayoutsProducer; stripe: Stripe | null }> {
  const verified = await requireVerifiedUserStrict()
  if (verified instanceof NextResponse) return verified
  if (verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can set up payouts' }, { status: 403 })
  }
  const producer = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: { id: true, email: true, username: true, stripeAccountId: true, payoutsStatus: true },
  })
  if (!producer) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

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
