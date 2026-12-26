import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { acceptsPayments } from '@/lib/payouts'

/** Public payment-availability check for restored feed beats. */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('ids') ?? ''
  const ids = Array.from(
    new Set(
      raw
        .split(',')
        .map(id => id.trim())
        .filter(id => /^[a-z0-9]+$/i.test(id)),
    ),
  ).slice(0, 100)
  if (ids.length === 0) return NextResponse.json({ statuses: {} })

  const rows = await prisma.beat.findMany({
    where: { id: { in: ids }, visibility: 'PUBLIC', removedAt: null, producer: { suspendedAt: null } },
    select: {
      id: true,
      producer: { select: { stripeAccountId: true, payoutsStatus: true } },
    },
  })
  const statuses: Record<string, boolean> = {}
  for (const row of rows) statuses[row.id] = acceptsPayments(row.producer)
  return NextResponse.json({ statuses })
}
