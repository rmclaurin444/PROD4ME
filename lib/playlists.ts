import { Prisma } from '@prisma/client'
import { prisma } from './prisma.ts'
import { publicUrl, BUCKET_ARTWORK } from './storage.ts'
import { acceptsPayments } from './payouts.ts'
import type { ShapedBeat } from './beats.ts'
import { MAX_BEATS_PER_PLAYLIST } from './playlist-limits.ts'

export { MAX_BEATS_PER_PLAYLIST } from './playlist-limits.ts'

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

// ---------------------------------------------------------------------------
// Playlist capacity + append helpers (shared by every write path)
// ---------------------------------------------------------------------------

export class PlaylistNotFoundError extends Error {
  constructor() {
    super('Playlist not found')
    this.name = 'PlaylistNotFoundError'
  }
}

export class PlaylistFullError extends Error {
  constructor() {
    super(`Playlist is full (max ${MAX_BEATS_PER_PLAYLIST} beats)`)
    this.name = 'PlaylistFullError'
  }
}

/** Serialize playlist writes on the playlist row, then verify ownership. */
export async function lockOwnedPlaylist(
  tx: Prisma.TransactionClient,
  playlistId: string,
  producerId: string,
) {
  await tx.$queryRaw`SELECT id FROM "Playlist" WHERE id = ${playlistId} FOR UPDATE`
  const playlist = await tx.playlist.findUnique({
    where: { id: playlistId },
    select: { producerId: true },
  })
  if (!playlist || playlist.producerId !== producerId) throw new PlaylistNotFoundError()
}

/** Position after the current tail. Reordering gaps are harmless. */
export async function nextPlaylistPosition(
  tx: Prisma.TransactionClient,
  playlistId: string,
): Promise<number> {
  const tail = await tx.beat.aggregate({
    where: { playlistId },
    _max: { playlistPosition: true },
  })
  return (tail._max.playlistPosition ?? -1) + 1
}

/** Lock a playlist, reject when full, and return the tail position for a new beat. */
export async function reservePlaylistSlotForNewBeat(
  tx: Prisma.TransactionClient,
  playlistId: string,
  producerId: string,
): Promise<number> {
  await lockOwnedPlaylist(tx, playlistId, producerId)
  const count = await tx.beat.count({
    where: { playlistId, removedAt: null },
  })
  if (count >= MAX_BEATS_PER_PLAYLIST) throw new PlaylistFullError()
  return nextPlaylistPosition(tx, playlistId)
}

/** Lock a playlist, enforce capacity, and append the given beats at the tail. */
export async function appendBeatsToPlaylist(
  tx: Prisma.TransactionClient,
  playlistId: string,
  producerId: string,
  beatIds: string[],
): Promise<number> {
  await lockOwnedPlaylist(tx, playlistId, producerId)
  const existing = await tx.beat.findMany({
    where: { playlistId },
    select: { id: true },
  })
  const existingIds = new Set(existing.map(beat => beat.id))
  const toAdd = Array.from(new Set(beatIds)).filter(id => !existingIds.has(id))
  if (toAdd.length === 0) return 0

  const count = await tx.beat.count({
    where: { playlistId, removedAt: null },
  })
  if (count + toAdd.length > MAX_BEATS_PER_PLAYLIST) throw new PlaylistFullError()

  let position = await nextPlaylistPosition(tx, playlistId)
  for (const beatId of toAdd) {
    await tx.beat.update({
      where: { id: beatId },
      data: { playlistId, playlistPosition: position++ },
    })
  }
  return toAdd.length
}
