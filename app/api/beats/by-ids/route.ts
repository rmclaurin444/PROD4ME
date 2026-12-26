import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { beatInclude, shapeBeat } from '@/lib/beats'

export const dynamic = 'force-dynamic'

/**
 * Resolve shaped beats for the owner's Saved Beats / My Library sections.
 * Allowed: public beats, the caller's own beats, and beats the caller already
 * holds a license for (licensees keep access if a beat later goes private).
 * Saved-only private beats are intentionally excluded.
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
  ).slice(0, 200)
  if (ids.length === 0) return NextResponse.json({ beats: [] })

  const rows = await prisma.beat.findMany({
    where: {
      id: { in: ids },
      removedAt: null,
      OR: [
        { visibility: 'PUBLIC', producer: { suspendedAt: null } },
        { producerId: verified.userId },
        { licenses: { some: { artistId: verified.userId } } },
      ],
    },
    include: beatInclude,
  })
  return NextResponse.json({ beats: await Promise.all(rows.map(beat => shapeBeat(beat))) })
}
