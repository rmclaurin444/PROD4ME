import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { MAX_BEATS_PER_PLAYLIST } from '@/lib/playlist-limits'
import { BUCKET_ARTWORK, publicUrl } from '@/lib/storage'

/** Lightweight producer playlist options for upload / beat-editor pickers. */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (session.user.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers own playlists' }, { status: 403 })
  }

  const rows = await prisma.playlist.findMany({
    where: { producerId: session.user.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      title: true,
      artKey: true,
      artPreset: true,
      _count: { select: { beats: { where: { removedAt: null } } } },
    },
  })

  const playlists = rows.map(row => {
    const beatCount = row._count.beats
    return {
      id: row.id,
      title: row.title,
      artUrl: row.artKey ? publicUrl(BUCKET_ARTWORK, row.artKey) : null,
      artPreset: row.artPreset,
      beatCount,
      isFull: beatCount >= MAX_BEATS_PER_PLAYLIST,
    }
  })

  return NextResponse.json({ playlists, maxBeats: MAX_BEATS_PER_PLAYLIST })
}
