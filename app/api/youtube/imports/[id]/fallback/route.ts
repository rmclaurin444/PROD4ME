import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { enqueueYouTubeImport } from '@/lib/jobs/queue'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import { getOwnedYouTubeImport, shapeYouTubeImport } from '@/lib/youtube/imports'
import { MAX_IMPORT_SOURCE_BYTES } from '@/lib/youtube/limits'
import {
  BUCKET_AUDIO,
  deleteObject,
  headObject,
  keyBelongsTo,
  objectExists,
} from '@/lib/storage'

/** POST /api/youtube/imports/[id]/fallback — body { sourceKey } for MP3/WAV/MP4. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can import YouTube videos' }, { status: 403 })
  }
  let body: { sourceKey?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (typeof body.sourceKey !== 'string' || !keyBelongsTo(body.sourceKey, 'imports', verified.userId)) {
    return NextResponse.json({ error: 'Invalid fallback file' }, { status: 400 })
  }
  const { id } = await params
  const row = await getOwnedYouTubeImport(id, verified.userId)
  if (!row) return NextResponse.json({ error: 'Import not found' }, { status: 404 })
  if (row.beatId) {
    return NextResponse.json({ error: 'Import already published' }, { status: 409 })
  }
  if (row.status === 'READY') {
    return NextResponse.json({ error: 'Import already has audio' }, { status: 409 })
  }
  if (row.status !== 'FALLBACK_REQUIRED' && row.status !== 'FAILED') {
    return NextResponse.json({ error: 'Import is not waiting for a fallback file' }, { status: 409 })
  }
  if (!(await objectExists(BUCKET_AUDIO, body.sourceKey))) {
    return NextResponse.json({ error: 'Fallback upload not found' }, { status: 400 })
  }
  const meta = await headObject(BUCKET_AUDIO, body.sourceKey)
  if (!meta || meta.size <= 0 || meta.size > MAX_IMPORT_SOURCE_BYTES) {
    return NextResponse.json({ error: 'Fallback file is too large or missing' }, { status: 400 })
  }
  const contentType = meta.contentType.toLowerCase()
  const ext = body.sourceKey.split('.').pop()?.toLowerCase() ?? ''
  const allowedType =
    contentType === 'video/mp4' ||
    contentType.startsWith('audio/') ||
    ext === 'mp4' ||
    ext === 'mp3' ||
    ext === 'wav'
  if (!allowedType) {
    return NextResponse.json({ error: 'Fallback file must be MP3, WAV or MP4' }, { status: 400 })
  }
  if (row.sourceKey && row.sourceKey !== body.sourceKey && keyBelongsTo(row.sourceKey, 'imports', verified.userId)) {
    try {
      await deleteObject({ bucket: BUCKET_AUDIO, key: row.sourceKey })
    } catch {
      // old temp file may already be gone
    }
  }
  const updated = await prisma.youTubeImport.update({
    where: { id: row.id },
    data: {
      sourceKey: body.sourceKey,
      status: 'QUEUED',
      errorCode: null,
      errorMessage: null,
    },
  })
  await enqueueYouTubeImport(updated.id)
  return NextResponse.json({ import: shapeYouTubeImport(updated) })
}
