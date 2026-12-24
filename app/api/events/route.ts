import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { ALL_EVENT_TYPES, type EventTypeName } from '@/lib/recommendations/constants'
import { rebuildUserVector } from '@/lib/recommendations/vectors.ts'

/**
 * Engagement event ingestion for the recommendation system. All validation
 * is server-side:
 *  - 401: not authenticated
 *  - 400: malformed JSON, unknown event type, or unknown beat id
 *  - dedupe: LIKE/SAVE/NOT_INTERESTED are idempotent per (user, beat, type) —
 *    a repeat call succeeds (200) and writes no second row; STREAM is capped
 *    at one event per user per beat every STREAM_DEDUPE_WINDOW_MS (extras are
 *    ignored without an error); LISTEN is emitted once per view by the client
 *    with metadata.listenPct (partial-listen taste signal, unlike weight-0
 *    STREAM), and REPLAY is emitted on each loop wrap (capped per view)
 *  - no event of any type is recorded for a producer's own beats (the request
 *    succeeds with `ownBeat: true`, writes no row and moves no counter)
 *
 * When an event is actually stored, the matching `Beat` counter is bumped
 * (streams/likes/saves/comments/shares) so the numbers in the feed and
 * dashboard track reality.
 */
const STREAM_DEDUPE_WINDOW_MS = 10 * 60 * 1000

export async function POST(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  const userId = verified.userId

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { beatId?: unknown; type?: unknown; metadata?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { beatId, type } = body

  if (typeof beatId !== 'string' || beatId.length === 0) {
    return NextResponse.json({ error: 'beatId is required' }, { status: 400 })
  }

  if (typeof type !== 'string' || !(ALL_EVENT_TYPES as string[]).includes(type)) {
    return NextResponse.json({ error: 'Invalid event type' }, { status: 400 })
  }

  // Prompt 13: optional feed tag (foryou/following) for analytics splits —
  // stored as JSON on the event row, never used by the recommendation math
  let metadata: Record<string, string | number | boolean> | null = null
  if (
    body.metadata &&
    typeof body.metadata === 'object' &&
    !Array.isArray(body.metadata)
  ) {
    const candidate = body.metadata as Record<string, string | number | boolean>
    const safe: Record<string, string | number | boolean> = {}
    for (const [key, value] of Object.entries(candidate)) {
      if (
        typeof key === 'string' &&
        key.length <= 40 &&
        (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') &&
        String(value).length <= 100
      ) {
        safe[key] = value
      }
    }
    if (Object.keys(safe).length > 0) metadata = safe
  }

  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    select: { id: true, producerId: true, visibility: true },
  })

  if (!beat || beat.visibility === 'PRIVATE') {
    return NextResponse.json({ error: 'Beat not found' }, { status: 400 })
  }

  const isOwnBeat = beat.producerId === userId
  if (isOwnBeat) {
    return NextResponse.json({ ok: true, ownBeat: true })
  }
  const duplicatesIgnored =
    type === 'LIKE' || type === 'SAVE' || type === 'NOT_INTERESTED'

  if (duplicatesIgnored) {
    const existing = await prisma.engagementEvent.findFirst({
      where: { userId, beatId, type: type as EventTypeName },
      select: { id: true },
    })

    if (existing) {
      const counts = await prisma.beat.findUnique({
        where: { id: beatId },
        select: { likes: true, saves: true },
      })
      return NextResponse.json({
        ok: true,
        duplicate: true,
        ...(counts ? { likes: counts.likes, saves: counts.saves } : {}),
      })
    }
  }

  // streams: replays within the dedupe window are silently ignored
  if (type === 'STREAM') {
    const recentStream = await prisma.engagementEvent.findFirst({
      where: {
        userId,
        beatId,
        type: 'STREAM',
        createdAt: { gte: new Date(Date.now() - STREAM_DEDUPE_WINDOW_MS) },
      },
      select: { id: true },
    })
    if (recentStream) {
      return NextResponse.json({ ok: true, duplicate: true })
    }
  }

  const ops: Array<Prisma.PrismaPromise<unknown>> = [
    prisma.engagementEvent.create({
      data: {
        userId,
        beatId,
        type: type as EventTypeName,
        metadata: metadata ?? Prisma.JsonNull,
      },
    }),
  ]

  // counters never move for a producer acting on their own beat
  const counter = counterOp(beatId, type as EventTypeName)
  if (counter) ops.push(counter)

  await prisma.$transaction(ops)

  // vector: rebuild before the response so a next-page request that follows
  // this event sees the updated taste vector. A rebuild failure is logged and
  // never fails the event request.
  await rebuildUserVector(userId).catch(err =>
    console.warn('rebuildUserVector failed for', userId, err)
  )

  // Like/save toggles get the authoritative counter back so a retried
  // optimistic action (offline reload / fast navigation) can reconcile.
  const counts =
    type === 'LIKE' || type === 'SAVE'
      ? await prisma.beat.findUnique({
          where: { id: beatId },
          select: { likes: true, saves: true },
        })
      : null

  return NextResponse.json({
    ok: true,
    ...(counts ? { likes: counts.likes, saves: counts.saves } : {}),
  })
}

/**
 * Unlike / unsave path: deletes the user's LIKE or SAVE event for a beat (so
 * the taste vector stops favoring it) and lowers the matching counter — again
 * skipping the producer's own beats. Vector rebuild is awaited before return.
 */
export async function DELETE(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  const userId = verified.userId

  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { beatId?: unknown; type?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { beatId, type } = body

  if (typeof beatId !== 'string' || beatId.length === 0) {
    return NextResponse.json({ error: 'beatId is required' }, { status: 400 })
  }
  if (type !== 'LIKE' && type !== 'SAVE') {
    return NextResponse.json({ error: 'Only LIKE and SAVE can be removed' }, { status: 400 })
  }

  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    select: { id: true, producerId: true },
  })
  if (!beat) {
    return NextResponse.json({ error: 'Beat not found' }, { status: 400 })
  }

  const deleted = await prisma.engagementEvent.deleteMany({
    where: { userId, beatId, type },
  })

  if (deleted.count > 0 && beat.producerId !== userId) {
    if (type === 'LIKE') {
      await prisma.$executeRaw`
        UPDATE "Beat" SET "likes" = GREATEST("likes" - 1, 0) WHERE id = ${beatId}`
    } else {
      await prisma.$executeRaw`
        UPDATE "Beat" SET "saves" = GREATEST("saves" - 1, 0) WHERE id = ${beatId}`
    }
  }

  if (deleted.count > 0) {
    await rebuildUserVector(userId).catch(err =>
      console.warn('rebuildUserVector failed for', userId, err)
    )
  }

  const counts = await prisma.beat.findUnique({
    where: { id: beatId },
    select: { likes: true, saves: true },
  })

  return NextResponse.json({
    ok: true,
    removed: deleted.count,
    ...(counts ? { likes: counts.likes, saves: counts.saves } : {}),
  })
}

/** Counter bump for a freshly stored event (null for types without one). */
function counterOp(beatId: string, type: EventTypeName): Prisma.PrismaPromise<unknown> | null {
  if (type === 'STREAM') {
    return prisma.beat.update({ where: { id: beatId }, data: { streams: { increment: 1 } } })
  }
  if (type === 'LIKE') {
    return prisma.beat.update({ where: { id: beatId }, data: { likes: { increment: 1 } } })
  }
  if (type === 'SAVE') {
    return prisma.beat.update({ where: { id: beatId }, data: { saves: { increment: 1 } } })
  }
  if (type === 'COMMENT') {
    return prisma.beat.update({ where: { id: beatId }, data: { comments: { increment: 1 } } })
  }
  if (type === 'SHARE') {
    return prisma.beat.update({ where: { id: beatId }, data: { shares: { increment: 1 } } })
  }
  return null
}


