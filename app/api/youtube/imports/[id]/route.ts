import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import {
  discardYouTubeImport,
  getOwnedYouTubeImport,
  shapeYouTubeImport,
} from '@/lib/youtube/imports'

export async function GET(
  _request: Request,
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
  const { id } = await params
  const row = await getOwnedYouTubeImport(id, verified.userId)
  if (!row) return NextResponse.json({ error: 'Import not found' }, { status: 404 })
  return NextResponse.json({ import: shapeYouTubeImport(row) })
}

export async function DELETE(
  _request: Request,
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
  const { id } = await params
  const result = await discardYouTubeImport(id, verified.userId)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ ok: true })
}
