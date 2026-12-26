import { prisma } from './prisma.ts'
import { publicUrl, BUCKET_ARTWORK } from './storage.ts'
import { acceptsPayments } from './payouts.ts'
import type { ShapedBeat } from './beats.ts'

export type ShapedPlaylist = {
  id: string
  title: string
  description: string | null
  artUrl: string | null
  artPreset: string | null
  visibility: 'PUBLIC' | 'PRIVATE'
  beats: ShapedBeat[]
}

/**
 * A producer's playlists with their beats, in playlist order. Beats are
 * shaped like feed beats (minus the audio presign — playlist views never
 * autoplay) so the existing PurchaseModal works on them as-is.
 *
 * Public profile views pass includePrivate=false: private playlists and
 * private beats inside public playlists are owner-only.
 */
export const PLAYLISTS_PAGE_SIZE = 12
export const PLAYLIST_BEATS_PAGE_SIZE = 100

export async function getProducerPlaylists(
  producerId: string,
  includePrivate = true,
  opts: { take?: number; skip?: number; beatsTake?: number } = {},
): Promise<ShapedPlaylist[]> {
  const playlists = await prisma.playlist.findMany({
    where: {
      producerId,
      ...(includePrivate ? {} : { visibility: 'PUBLIC' as const }),
    },
    orderBy: { createdAt: 'desc' },
    ...(opts.take !== undefined ? { take: Math.max(0, opts.take) } : {}),
    ...(opts.skip !== undefined ? { skip: Math.max(0, opts.skip) } : {}),
    include: {
      beats: {
        where: { removedAt: null, ...(includePrivate ? {} : { visibility: 'PUBLIC' as const }) },
        orderBy: [{ playlistPosition: 'asc' }, { createdAt: 'asc' }],
        ...(opts.beatsTake !== undefined ? { take: Math.max(0, opts.beatsTake) } : {}),
        include: {
          producer: { select: { name: true, stripeAccountId: true, payoutsStatus: true } },
          tags: { select: { name: true } },
          _count: { select: { licenses: true } },
        },
      },
    },
  })

  return Promise.all(
    playlists.map(async playlist => ({
      id: playlist.id,
      title: playlist.title,
      description: playlist.description,
      artUrl: playlist.artKey ? publicUrl(BUCKET_ARTWORK, playlist.artKey) : null,
      artPreset: playlist.artPreset,
      visibility: playlist.visibility,
      beats: await Promise.all(
        playlist.beats.map(async beat => {
          const inheritedCover = !beat.artKey && !beat.artPreset
          const hasOwnArt = Boolean(beat.artKey || beat.artPreset)
          const fallbackArt = inheritedCover ? playlist.artKey ?? null : null
          return {
            id: beat.id,
            title: beat.title,
            producer: beat.producer.name,
            producerId: playlist.producerId,
            avatar: playlist.producerId.slice(0, 2).toUpperCase(),
            avatarUrl: null,
            tags: beat.tags.map(tag => tag.name),
            bpm: beat.bpm,
            musicalKey: beat.musicalKey,
            price: beat.price,
            exclusivePriceCents: beat.exclusivePriceCents,
            exclusiveSold: beat.exclusiveSold,
            licenseCount: beat._count.licenses,
            streams: beat.streams,
            likes: beat.likes,
            saves: beat.saves,
            shares: beat.shares,
            comments: beat.comments,
            durationSec: beat.durationSec,
            artUrl: beat.artKey
              ? publicUrl(BUCKET_ARTWORK, beat.artKey)
              : fallbackArt
                ? publicUrl(BUCKET_ARTWORK, fallbackArt)
                : null,
            artPreset: beat.artPreset ?? (inheritedCover ? playlist.artPreset ?? null : null),
            artSource: hasOwnArt
              ? ('beat' as const)
              : fallbackArt || (inheritedCover && playlist.artPreset)
                ? ('playlist' as const)
                : ('none' as const),
            visibility: beat.visibility,
            peaks: Array.isArray(beat.peaks) ? (beat.peaks as number[]) : null,
            // playlist views never autoplay — the presigned preview URL is not needed
            audioUrl: '',
            producerAcceptsPayments: acceptsPayments(beat.producer),
          }
        }),
      ),
    }))
  )
}
