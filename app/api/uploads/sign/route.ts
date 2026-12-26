import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import {
  UPLOAD_RULES,
  buildKey,
  extensionFromMime,
  getUploadUrl,
  type UploadKind,
} from '@/lib/storage'

/**
 * POST /api/uploads/sign — issues a presigned PUT so the browser can upload
 * a file straight to R2. Body: { kind, contentType, size }. The file bytes
 * never pass through this server.
 *
 * Per kind (UPLOAD_RULES in lib/storage.ts):
 *  - audio         → private bucket, mpeg/wav, 100MB, producers only
 *  - artwork       → public bucket, jpeg/png/webp/gif/mp4/webm/mov, 25MB
 *  - avatar/banner → public bucket, jpeg/png/webp, 5MB
 *
 * The client PUTs the file to uploadUrl, then submits the form with the
 * returned key. The receiving save routes HeadObject-verify the key before
 * writing it to the database.
 */
export async function POST(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  let body: { kind?: string; contentType?: string; size?: number }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const { kind, contentType, size } = body

  if (
    kind !== 'audio' &&
    kind !== 'artwork' &&
    kind !== 'avatar' &&
    kind !== 'banner' &&
    kind !== 'import-source'
  ) {
    return NextResponse.json(
      { error: 'kind must be "audio", "artwork", "avatar", "banner" or "import-source"' },
      { status: 400 }
    )
  }
  if (kind === 'import-source' && !getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const rule = UPLOAD_RULES[kind as UploadKind]

  if (!contentType) {
    return NextResponse.json({ error: 'contentType is required' }, { status: 400 })
  }
  const mime = contentType.toLowerCase()
  if (!rule.mimes.includes(mime)) {
    return NextResponse.json(
      { error: `Unsupported file type for ${kind}: ${contentType}` },
      { status: 400 }
    )
  }

  if (rule.producersOnly && verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can upload audio' }, { status: 403 })
  }

  if (typeof size !== 'number' || !Number.isFinite(size) || size <= 0) {
    return NextResponse.json({ error: 'size is required' }, { status: 400 })
  }
  if (size > rule.maxBytes) {
    return NextResponse.json(
      { error: `File too large. Max ${kind} size is ${Math.floor(rule.maxBytes / (1024 * 1024))}MB` },
      { status: 400 }
    )
  }

  const key = buildKey(rule.prefix, verified.userId, extensionFromMime(mime))
  try {
    const uploadUrl = await getUploadUrl({ bucket: rule.bucket, key, contentType: mime, maxBytes: size })
    return NextResponse.json({ uploadUrl, key })
  } catch (error) {
    console.error('Upload sign error:', error)
    return NextResponse.json({ error: 'Could not create upload URL' }, { status: 500 })
  }
}
