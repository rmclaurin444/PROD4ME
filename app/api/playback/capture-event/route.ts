import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkRateLimit } from '@/lib/rate-limit'
import { resolvePlaybackSession } from '@/lib/preview/session'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/playback/capture-event — native shell reports that screen capture
 * was detected (no screen contents, only platform + optional beat id). Tied to
 * the playback session for abuse review.
 */
export async function POST(request: Request) {
  const account = await auth()
  const userId = account?.user?.id?.trim() || null
  let body: { platform?: unknown; beatId?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const platform = body.platform === 'android' || body.platform === 'ios' ? body.platform : null
  if (!platform) {
    return NextResponse.json({ error: 'platform must be "android" or "ios"' }, { status: 400 })
  }
  const beatId =
    typeof body.beatId === 'string' && body.beatId.length > 0 && body.beatId.length <= 64
      ? body.beatId
      : null

  const { session } = await resolvePlaybackSession(request, userId)
  const limit = await checkRateLimit(`capture-event:${session.id}`, 10, 60_000)
  if (!limit.ok) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  await prisma.playbackCaptureEvent.create({
    data: { sessionId: session.id, beatId, platform },
  })
  return NextResponse.json({ ok: true })
}
