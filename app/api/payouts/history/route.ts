import { NextResponse } from 'next/server'
import { requirePayoutsProducer } from '@/lib/payouts-route'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/** Payout history page size (Prompt 18, B5). */
const PAGE_SIZE = 20

/**
 * GET /api/payouts/history?cursor= — the producer's Payout rows, newest
 * first, 20 per page. `cursor` is the last row's id from the previous page
 * (keyset on createdAt desc + id desc so rows created in the same second
 * still paginate cleanly). Payout rows are created both by cash-outs and by
 * the payout webhook for automatic payouts.
 */
export async function GET(request: Request) {
  const gate = await requirePayoutsProducer()
  if (gate instanceof NextResponse) return gate
  const { producer } = gate

  const cursorId = new URL(request.url).searchParams.get('cursor')

  const cursorRow = cursorId
    ? await prisma.payout.findUnique({ where: { id: cursorId }, select: { id: true, createdAt: true } })
    : null
  if (cursorId && !cursorRow) {
    return NextResponse.json({ error: 'Unknown cursor' }, { status: 400 })
  }

  const payouts = await prisma.payout.findMany({
    where: {
      producerId: producer.id,
      ...(cursorRow
        ? {
            OR: [
              { createdAt: { lt: cursorRow.createdAt } },
              { createdAt: cursorRow.createdAt, id: { lt: cursorRow.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      stripePayoutId: true,
      amountCents: true,
      currency: true,
      method: true,
      status: true,
      arrivalDate: true,
      failureMessage: true,
      bankLast4: true,
      createdAt: true,
    },
  })

  // drop the peeked row that only told us there is another page
  const page = payouts.slice(0, PAGE_SIZE)
  const nextCursor = payouts.length > PAGE_SIZE ? page[page.length - 1]!.id : null

  return NextResponse.json({
    payouts: page.map(payout => ({
      id: payout.id,
      amountCents: payout.amountCents,
      currency: payout.currency,
      method: payout.method,
      status: payout.status,
      arrivalDate: payout.arrivalDate?.toISOString() ?? null,
      failureMessage: payout.failureMessage,
      bankLast4: payout.bankLast4,
      createdAt: payout.createdAt.toISOString(),
    })),
    nextCursor,
  })
}
