import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { previewAudioUrl } from '@/lib/preview/config'

/**
 * Lightweight preview-status refresh for feed cards that loaded while the
 * full-length watermarked derivative was still processing. Only public beats
 * are returned; statuses are safe to cache-free poll (private beats stay private).
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('ids') ?? ''
  const ids = Array.from(
    new Set(
      raw
        .split(',')
        .map(id => id.trim())
        .filter(id => /^[a-z0-9]+$/i.test(id))
    )
  ).slice(0, 100)
  if (ids.length === 0) return NextResponse.json({ statuses: {} })

  const rows = await prisma.beat.findMany({
    where: { id: { in: ids }, visibility: 'PUBLIC' },
    select: { id: true, previewStatus: true, previewKey: true },
  })
  const statuses: Record<
    string,
    { previewStatus: 'PENDING' | 'READY' | 'FAILED'; audioUrl: string }
  > = {}
  for (const row of rows) {
    statuses[row.id] = {
      previewStatus: row.previewStatus,
      audioUrl: previewAudioUrl(row.id, row.previewStatus, row.previewKey),
    }
  }
  return NextResponse.json({ statuses })
}
