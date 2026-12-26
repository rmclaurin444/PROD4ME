import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

/**
 * Authoritative engagement counters for restored feed beats. Only public beats
 * (or the caller's own beats) are returned.
 */
export async function GET(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const raw = new URL(request.url).searchParams.get('ids') ?? ''
  const ids = Array.from(
    new Set(
      raw
        .split(',')
        .map(id => id.trim())
        .filter(id => /^[a-z0-9]+$/i.test(id))
    )
  ).slice(0, 500)
  if (ids.length === 0) return NextResponse.json({ counters: {} })

  const rows = await prisma.beat.findMany({
    where: {
      id: { in: ids },
      removedAt: null,
      OR: [{ visibility: 'PUBLIC', producer: { suspendedAt: null } }, { producerId: verified.userId }],
    },
    select: {
      id: true,
      streams: true,
      likes: true,
      saves: true,
      shares: true,
      comments: true,
    },
  })
  const counters = Object.fromEntries(
    rows.map(row => [
      row.id,
      {
        streams: row.streams,
        likes: row.likes,
        saves: row.saves,
        shares: row.shares,
        comments: row.comments,
      },
    ])
  )
  return NextResponse.json({ counters })
}
