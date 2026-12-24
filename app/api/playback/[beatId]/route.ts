import { NextResponse, type NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkRateLimit } from '@/lib/rate-limit'
import {
  PLAYBACK_COOKIE,
  PLAYBACK_RATE_LIMIT_PER_MINUTE,
  PLAYBACK_SESSION_DAYS,
} from '@/lib/preview/config'
import {
  getOrCreateWatermarkedUrl,
  PreviewUnavailableError,
} from '@/lib/preview/playback'
import { resolvePlaybackSession } from '@/lib/preview/session'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function attachCookie(response: NextResponse, token: string | null) {
  if (!token) return response
  response.cookies.set({
    name: PLAYBACK_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: PLAYBACK_SESSION_DAYS * 24 * 60 * 60,
  })
  return response
}

/**
 * GET /api/playback/[beatId]
 *
 * The only feed audio endpoint. Resolves/creates a signed playback session
 * (HttpOnly cookie), records access, then redirects to a short-lived URL for
 * that session's cached full-length inaudibly watermarked render. The master
 * audio key is
 * never exposed. Guaranteed no fallback to the master when preview is missing.
 */
export async function GET(request: NextRequest, ctx: { params: Promise<{ beatId: string }> }) {
  const { beatId } = await ctx.params
  if (!beatId) return NextResponse.json({ error: 'Beat not found' }, { status: 404 })

  const account = await auth()
  const userId = account?.user?.id?.trim() || null
  const { session, cookieToken } = await resolvePlaybackSession(request, userId)

  const limit = await checkRateLimit(
    `playback:${session.id}`,
    PLAYBACK_RATE_LIMIT_PER_MINUTE,
    60_000
  )
  if (!limit.ok) {
    const res = NextResponse.json(
      { error: 'Too many playback requests. Try again shortly.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec), 'Cache-Control': 'no-store' } }
    )
    return attachCookie(res, cookieToken)
  }

  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    select: {
      id: true,
      producerId: true,
      previewKey: true,
      previewStatus: true,
      visibility: true,
    },
  })
  if (!beat || (beat.visibility === 'PRIVATE' && beat.producerId !== userId)) {
    const res = NextResponse.json({ error: 'Beat not found' }, { status: 404 })
    return attachCookie(res, cookieToken)
  }

  try {
    const { url } = await getOrCreateWatermarkedUrl({ session, beat })
    await prisma.playbackAccess.create({
      data: { sessionId: session.id, beatId: beat.id },
    })
    const res = NextResponse.redirect(url, 302)
    res.headers.set('Cache-Control', 'private, no-store')
    res.headers.set('Referrer-Policy', 'no-referrer')
    return attachCookie(res, cookieToken)
  } catch (error) {
    const status = error instanceof PreviewUnavailableError ? error.status : 500
    if (!(error instanceof PreviewUnavailableError)) {
      console.error(`Playback render failed for beat ${beat.id}:`, error)
    }
    const res = NextResponse.json(
      {
        error:
          error instanceof PreviewUnavailableError
            ? error.message
            : 'Could not prepare preview',
      },
      { status, headers: { 'Cache-Control': 'no-store' } }
    )
    return attachCookie(res, cookieToken)
  }
}
