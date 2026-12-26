import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { enqueueYouTubeImport } from '@/lib/jobs/queue'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import { verifyImportVideos } from '@/lib/youtube/api'
import { getYouTubeSession } from '@/lib/youtube/session'
import {
  createYouTubeImportRows,
  listProducerYouTubeImports,
  shapeYouTubeImport,
} from '@/lib/youtube/imports'
import {
  dailyLimitError,
  startOfUtcDay,
  validateImportBatch,
} from '@/lib/youtube/limits'

/** GET /api/youtube/imports?pending=1 or ?ids=id1,id2 — owner-scoped status. */
export async function GET(request: Request) {
  if (!getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can import YouTube videos' }, { status: 403 })
  }
  const params = new URL(request.url).searchParams
  const pending = params.get('pending') === '1'
  const idsRaw = params.get('ids')
  const ids = idsRaw
    ? idsRaw
        .split(',')
        .map(value => value.trim())
        .filter(Boolean)
    : undefined
  if (ids && (ids.length === 0 || ids.length > 50)) {
    return NextResponse.json({ error: 'Too many import IDs' }, { status: 400 })
  }
  const imports = await listProducerYouTubeImports({
    producerId: verified.userId,
    ids,
    pending,
  })
  return NextResponse.json({ imports })
}

/** POST /api/youtube/imports — body { videoIds, rightsConfirmed }. */
export async function POST(request: Request) {
  if (!getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can import YouTube videos' }, { status: 403 })
  }

  let body: { videoIds?: unknown; rightsConfirmed?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (body.rightsConfirmed !== true) {
    return NextResponse.json(
      {
        error: 'Confirm that you own or control the rights to every selected beat',
        code: 'RIGHTS_CONFIRMATION_REQUIRED',
      },
      { status: 400 },
    )
  }
  const batch = validateImportBatch(body.videoIds)
  if (!batch.ok) return NextResponse.json({ error: batch.error }, { status: 400 })

  const token = await getYouTubeSession(verified.userId)
  if (!token) {
    return NextResponse.json(
      { error: 'Connect YouTube to import videos', code: 'YOUTUBE_NOT_CONNECTED' },
      { status: 401 },
    )
  }

  const now = new Date()
  const importedToday = await prisma.youTubeImport.count({
    where: { producerId: verified.userId, createdAt: { gte: startOfUtcDay(now) } },
  })
  const limitError = dailyLimitError(importedToday, batch.videoIds.length)
  if (limitError) {
    return NextResponse.json(
      { error: limitError, code: 'YOUTUBE_DAILY_LIMIT' },
      { status: 429 },
    )
  }

  let verifiedVideos
  try {
    verifiedVideos = await verifyImportVideos({
      accessToken: token.accessToken,
      channelId: token.channelId,
      videoIds: batch.videoIds,
    })
  } catch (error) {
    console.error('YouTube import verification failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Could not verify YouTube videos' }, { status: 502 })
  }
  const rejected = verifiedVideos.filter(item => item.error)
  if (rejected.length > 0) {
    return NextResponse.json(
      {
        error: 'Some videos cannot be imported',
        code: 'YOUTUBE_VIDEO_INELIGIBLE',
        details: rejected.map(item => ({
          videoId: item.video.videoId,
          reason: item.error,
          error: item.errorMessage,
        })),
      },
      { status: 400 },
    )
  }

  const rows = await createYouTubeImportRows({
    producerId: verified.userId,
    channelId: token.channelId,
    videos: verifiedVideos.map(item => item.video),
    rightsConfirmedAt: now,
    now,
  })
  await Promise.allSettled(rows.map(row => enqueueYouTubeImport(row.id)))
  return NextResponse.json({ imports: rows.map(shapeYouTubeImport) }, { status: 201 })
}
