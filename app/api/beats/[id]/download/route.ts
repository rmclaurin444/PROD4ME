import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { BUCKET_AUDIO, objectExists, presignAttachmentDownload } from '@/lib/storage'

function safeFilename(title: string, ext: string) {
  const base = title.replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 60) || 'beat'
  if (base.includes('.')) return base
  return `${base}.${ext}`
}

/**
 * GET /api/beats/[id]/download — full-quality audio download for a single
 * beat. Allowed when the caller holds a license for the beat, the beat is
 * free, or the caller is its producer; otherwise 403. Replies with a 302
 * redirect to a presigned GET (5 minutes) that forces a browser download.
 */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const userId = session.user.id

  const { id } = await ctx.params
  const beat = await prisma.beat.findUnique({
    where: { id },
    select: { audioKey: true, title: true, price: true, producerId: true, visibility: true, removedAt: true, producer: { select: { suspendedAt: true } } },
  })
  if (!beat) {
    return NextResponse.json({ error: 'Beat not found' }, { status: 404 })
  }

  const isProducer = beat.producerId === userId
  // Private or removed beats cannot be downloaded just because they are free; existing
  // license holders and the producer keep access.
  const isFree = beat.price === 0 && ((beat.visibility === 'PUBLIC' && !beat.removedAt && !beat.producer.suspendedAt) || isProducer)
  let hasLicense = false
  if (!isProducer && !isFree) {
    const license = await prisma.license.findFirst({
      where: { beatId: id, artistId: userId },
      select: { id: true },
    })
    hasLicense = license !== null
  }
  if (!isProducer && !isFree && !hasLicense) {
    return NextResponse.json({ error: 'You need a license to download this beat' }, { status: 403 })
  }

  if (!(await objectExists(BUCKET_AUDIO, beat.audioKey))) {
    return NextResponse.json(
      { error: 'The audio file for this beat is missing (seeded test data has no audio)' },
      { status: 404 }
    )
  }

  const ext = beat.audioKey.includes('.') ? beat.audioKey.split('.').pop()!.toLowerCase() : 'mp3'
  try {
    const downloadUrl = await presignAttachmentDownload(
      BUCKET_AUDIO,
      beat.audioKey,
      300,
      safeFilename(beat.title, ext)
    )
    return NextResponse.redirect(downloadUrl, 302)
  } catch (error) {
    console.error('Beat download presign error:', error)
    return NextResponse.json({ error: 'Could not prepare download' }, { status: 500 })
  }
}
