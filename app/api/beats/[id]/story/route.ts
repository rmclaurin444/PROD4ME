import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { getOrCreateBeatStoryClip, getPublicStoryBeat } from '@/lib/stories'
import { STORY_MAX_SECONDS, STORY_MIME, STORY_MIN_SECONDS } from '@/lib/story-config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

/**
 * POST /api/beats/[id]/story { durationSec } — render (or return cached) a
 * 1080×1920 MP4 Story clip for a PUBLIC beat. Signed-in users only; the clip
 * is served same-origin as video/mp4 so the browser can preview, download or
 * pass it to the OS share sheet as a File. Audio plays once (no loop).
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const { id } = await ctx.params

  let body: { durationSec?: unknown }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  const requested = Number(body.durationSec)
  if (
    !Number.isFinite(requested) ||
    !Number.isInteger(requested) ||
    requested < STORY_MIN_SECONDS ||
    requested > STORY_MAX_SECONDS
  ) {
    return bad(`Story length must be a whole number from ${STORY_MIN_SECONDS} to ${STORY_MAX_SECONDS} seconds`)
  }

  const found = await getPublicStoryBeat(id)
  if (!found) return bad('Beat not found', 404)
  const { beat, shaped } = found

  try {
    const clip = await getOrCreateBeatStoryClip(beat, shaped, requested)
    return new Response(new Uint8Array(clip.buffer), {
      status: 200,
      headers: {
        'Content-Type': STORY_MIME,
        'Content-Length': String(clip.buffer.length),
        'Cache-Control': 'private, max-age=3600',
        'X-Story-Duration': String(clip.durationSec),
        'X-Story-Cached': clip.cached ? '1' : '0',
      },
    })
  } catch (error) {
    console.error('Story clip render failed for', id, error)
    return bad('Story rendering is unavailable right now', 503)
  }
}
