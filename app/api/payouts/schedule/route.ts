import { NextResponse } from 'next/server'
import { requirePayoutsProducer, stripeErrorSummary } from '@/lib/payouts-route'
import { invalidateBalanceCache, setPayoutSchedule } from '@/lib/payouts'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/**
 * PATCH /api/payouts/schedule — { schedule: 'DAILY' | 'WEEKLY' | 'MANUAL' }
 * (Prompt 18, Part B2). Updates the connected account's payout schedule
 * through the Balance Settings API, then mirrors it to User.payoutSchedule.
 * Stripe's error message is returned when it refuses the change (e.g. a
 * manual schedule switch Stripe blocks during a pending payout).
 *
 * When PAYOUT_DELAY_DAYS is set, automatic schedules also hold funds that
 * many extra days (see lib/payouts.ts and DEPLOY.md).
 */
export async function PATCH(request: Request) {
  const gate = await requirePayoutsProducer({ needStripe: true, needActive: true })
  if (gate instanceof NextResponse) return gate
  const { producer, stripe } = gate

  let body: { schedule?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const schedule = body.schedule
  if (schedule !== 'DAILY' && schedule !== 'WEEKLY' && schedule !== 'MANUAL') {
    return NextResponse.json({ error: 'schedule must be DAILY, WEEKLY or MANUAL' }, { status: 400 })
  }

  try {
    await setPayoutSchedule(stripe!, producer.stripeAccountId!, schedule)
  } catch (error) {
    // Stripe refused (e.g. pending payout on the account) — show why
    const err = error as { type?: string; code?: string; message?: string }
    console.error(`Payout schedule update failed: ${stripeErrorSummary(error)}`)
    return NextResponse.json(
      { error: err.message ?? 'Stripe refused the schedule change' },
      { status: 400 }
    )
  }

  const updated = await prisma.user.update({
    where: { id: producer.id },
    data: { payoutSchedule: schedule },
    select: { payoutSchedule: true },
  })
  invalidateBalanceCache(producer.id)

  return NextResponse.json({ payoutSchedule: updated.payoutSchedule })
}
