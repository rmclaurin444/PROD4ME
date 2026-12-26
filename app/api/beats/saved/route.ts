import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { beatInclude, shapeBeat, type ShapedBeat } from '@/lib/beats'
import { getReactionState } from '@/lib/reactions'

export const dynamic = 'force-dynamic'

const DEFAULT_LIMIT = 24
const MAX_LIMIT = 50

/**
 * Paginated Saved Beats for the authenticated user.
 *   GET /api/beats/saved?offset=0&limit=24
 * Returns only beats the caller may still view (public, own, or licensed) and
 * bounds every query to one page of SAVE events.
 */
export async function GET(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const url = new URL(request.url)
  const rawOffset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10)
  const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10)
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT)
    : DEFAULT_LIMIT

  // Pull one extra SAVE row to know whether another page exists. SAVE events
  // are deduplicated by /api/events, so one row is one saved beat.
  const events = await prisma.engagementEvent.findMany({
    where: { userId: verified.userId, type: 'SAVE' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: offset,
    take: limit + 1,
    select: { beatId: true },
  })
  const hasMore = events.length > limit
  const pageIds = events.slice(0, limit).map(event => event.beatId)
  if (pageIds.length === 0) {
    return NextResponse.json({ beats: [] as ShapedBeat[], nextOffset: null })
  }

  const rows = await prisma.beat.findMany({
    where: {
      id: { in: pageIds },
      removedAt: null,
      OR: [
        { visibility: 'PUBLIC', producer: { suspendedAt: null } },
        { producerId: verified.userId },
        { licenses: { some: { artistId: verified.userId } } },
      ],
    },
    include: beatInclude,
  })
  const byId = new Map(rows.map(row => [row.id, row]))
  const beats: ShapedBeat[] = []
  for (const id of pageIds) {
    const row = byId.get(id)
    if (row) beats.push(await shapeBeat(row))
  }

  const reactions = await getReactionState(
    verified.userId,
    beats.map(beat => beat.id),
  )
  return NextResponse.json({
    beats,
    nextOffset: hasMore ? offset + limit : null,
    likedBeatIds: reactions.liked,
    savedBeatIds: reactions.saved,
  })
}
