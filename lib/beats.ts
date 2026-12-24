import { Prisma } from '@prisma/client'
import { prisma } from './prisma.ts'
import { BUCKET_ARTWORK, isMediaKey, publicUrl } from './storage.ts'
import { acceptsPayments } from './payouts.ts'
import type { PreviewStatusValue } from './preview/config.ts'
import { previewAudioUrl } from './preview/config.ts'

export const beatInclude = {
  producer: { select: { id: true, name: true, username: true, avatar: true, stripeAccountId: true, payoutsStatus: true } },
  tags: { select: { id: true, name: true, slug: true } },
  playlist: { select: { id: true, visibility: true, artKey: true, artPreset: true } },
  _count: { select: { licenses: true } },
}

export type ShapedBeat = {
  id: string
  title: string
  producer: string
  producerId: string
  /** Fallback initials shown when the producer has no profile photo. */
  avatar: string
  /** Resolved profile photo URL (R2 key → public/media-proxy URL), or null. */
  avatarUrl: string | null
  tags: string[]
  bpm: number | null
  musicalKey: string | null
  price: number
  exclusivePriceCents: number | null
  exclusiveSold: boolean
  licenseCount: number
  streams: number
  likes: number
  saves: number
  shares: number
  comments: number
  durationSec: number | null
  artUrl: string | null
  artPreset: string | null
  /** Where the cover comes from: beat's own upload/preset, playlist fallback, or none. */
  artSource: 'beat' | 'playlist' | 'none'
  /** Owner-only PRIVATE beats stay out of discovery and public profiles. */
  visibility: 'PUBLIC' | 'PRIVATE'
  peaks: number[] | null
  /** Only a watermarked preview URL; empty until the 60s derivative is ready. */
  audioUrl: string
  previewStatus: PreviewStatusValue
  previewStartSec: number
  /** Prompt 13: Following feed only — posted after the user's last visit */
  isNew?: boolean
  /** Prompt 17: false when the producer's payouts aren't active yet, so paid
   *  licenses can't be bought or offered on (the price still shows). Absent
   *  on shapes that don't know (the server still checks). */
  producerAcceptsPayments?: boolean
}

export type BeatWithRelations = Prisma.BeatGetPayload<{ include: typeof beatInclude }>

/** DB row (with beatInclude relations) → client feed shape. Shared by the
 *  server-rendered loader and the recommendation feed so playback behavior,
 *  presigned audio, artwork URLs, and counters stay identical everywhere. */
export async function shapeBeat(beat: BeatWithRelations): Promise<ShapedBeat> {
  const rawAvatar = beat.producer.avatar?.trim() ?? ''
  // DB avatar is normally an R2 object key ("avatars/<userId>/<id>.<ext>"),
  // but seeded accounts store plain initials ("MK"). Resolve keys server-side
  // through publicUrl (so MEDIA_PROXY stays transparent) and never feed the
  // raw key into the initials fallback.
  const avatarUrl =
    rawAvatar && isMediaKey(rawAvatar)
      ? publicUrl(BUCKET_ARTWORK, rawAvatar)
      : /^https?:\/\//i.test(rawAvatar)
        ? rawAvatar
        : null
  const initials = beat.producer.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const initialsText =
    initials.length > 1
      ? (initials[0][0] + initials[initials.length - 1][0]).toUpperCase()
      : beat.producer.name.trim().slice(0, 2).toUpperCase()
  const avatar = avatarUrl ? initialsText : rawAvatar || initialsText

  const inheritedCover = !beat.artKey && !beat.artPreset && !beat.artUrl
  const fallbackPlaylistArt = inheritedCover ? beat.playlist?.artKey ?? null : null
  const hasOwnArt = Boolean(beat.artKey || beat.artPreset || beat.artUrl)
  const artUrl = beat.artKey
    ? publicUrl(BUCKET_ARTWORK, beat.artKey)
    : beat.artUrl ?? (fallbackPlaylistArt ? publicUrl(BUCKET_ARTWORK, fallbackPlaylistArt) : null)
  const artPreset = beat.artPreset ?? (inheritedCover ? beat.playlist?.artPreset ?? null : null)
  const artSource: ShapedBeat['artSource'] = hasOwnArt
    ? 'beat'
    : artUrl || artPreset
      ? 'playlist'
      : 'none'

  return {
    id: beat.id,
    title: beat.title,
    producer: beat.producer.username,
    producerId: beat.producer.id,
    avatar,
    avatarUrl,
    tags: beat.tags.map(t => t.name),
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
    artUrl,
    artPreset,
    artSource,
    visibility: beat.visibility,
    peaks: Array.isArray(beat.peaks) ? (beat.peaks as number[]) : null,
    audioUrl: previewAudioUrl(beat.id, beat.previewStatus as PreviewStatusValue, beat.previewKey),
    previewStatus: beat.previewStatus as PreviewStatusValue,
    previewStartSec: beat.previewStartSec,
    producerAcceptsPayments: acceptsPayments(beat.producer),
  }
}

export async function getBeat(id: string): Promise<ShapedBeat | null> {
  const beat = await prisma.beat.findUnique({ where: { id }, include: beatInclude })
  return beat ? shapeBeat(beat) : null
}

/** All of a producer's own beats, including PRIVATE ones (dashboard/profile). */
export async function getOwnBeats(producerId: string): Promise<ShapedBeat[]> {
  const beats = await prisma.beat.findMany({
    where: { producerId },
    include: beatInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  return Promise.all(beats.map(beat => shapeBeat(beat)))
}

export async function getBeatsPage(
  offset = 0,
  limit = 10,
): Promise<{ beats: ShapedBeat[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.beat.findMany({
      where: { visibility: 'PUBLIC' },
      include: beatInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: Math.max(0, offset),
      take: Math.max(1, limit),
    }),
    prisma.beat.count({ where: { visibility: 'PUBLIC' } }),
  ])
  return { beats: await Promise.all(rows.map(beat => shapeBeat(beat))), total }
}

export async function getBeats(take = 50, interestNames: string[] = []): Promise<ShapedBeat[]> {
  const beats = await prisma.beat.findMany({
    where: { visibility: 'PUBLIC' },
    include: beatInclude,
    orderBy: { createdAt: 'desc' },
    take,
  })

  const shaped = await Promise.all(beats.map(beat => shapeBeat(beat)))

  // Interest-aware ranking: reorder (never filter) by how many of the
  // viewer's genre interests appear in a beat's tags. Beats sharing more
  // interests rise; ties (and zero-overlap beats) stay newest-first.
  if (interestNames.length > 0) {
    const interestSet = new Set(interestNames.map(name => name.toLowerCase()))
    const scored = shaped.map((beat, index) => ({
      index,
      overlap: beat.tags.reduce(
        (count, tag) => count + (interestSet.has(tag.toLowerCase()) ? 1 : 0),
        0,
      ),
    }))
    scored.sort((a, b) => b.overlap - a.overlap || a.index - b.index)
    return scored.map(entry => shaped[entry.index])
  }

  return shaped
}

export function formatStreams(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(n)
}
