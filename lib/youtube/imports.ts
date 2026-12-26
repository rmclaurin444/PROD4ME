import { prisma } from '../prisma.ts'
import {
  BUCKET_ARTWORK,
  BUCKET_AUDIO,
  deleteObject,
  getPublicUrl,
  keyBelongsTo,
  objectExists,
} from '../storage.ts'
import type { YouTubeImport } from '@prisma/client'
import type { YouTubeImportView, YouTubeImportStatus } from './types.ts'
import type { YouTubeVideo } from './eligibility.ts'
import { YOUTUBE_IMPORT_TTL_MS } from './limits.ts'

function peaksArray(value: unknown): number[] | null {
  return Array.isArray(value) && value.every(v => typeof v === 'number') ? (value as number[]) : null
}

export function shapeYouTubeImport(row: YouTubeImport): YouTubeImportView {
  return {
    id: row.id,
    youtubeVideoId: row.youtubeVideoId,
    title: row.title,
    status: row.status as YouTubeImportStatus,
    errorCode: row.errorCode,
    errorMessage: row.errorMessage,
    audioKey: row.audioKey,
    artKey: row.artKey,
    artUrl: row.artKey ? getPublicUrl(row.artKey) : null,
    thumbnailUrl: row.thumbnailUrl,
    peaks: peaksArray(row.peaks),
    durationSec: row.durationSec,
    rightsConfirmedAt: row.rightsConfirmedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    beatId: row.beatId,
    createdAt: row.createdAt.toISOString(),
  }
}

export async function listPendingYouTubeImports(
  producerId: string,
  now = new Date(),
): Promise<YouTubeImportView[]> {
  const rows = await prisma.youTubeImport.findMany({
    where: {
      producerId,
      beatId: null,
      status: { not: 'EXPIRED' },
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
  return rows.map(shapeYouTubeImport)
}

export async function listProducerYouTubeImports(input: {
  producerId: string
  ids?: string[]
  pending?: boolean
  now?: Date
}): Promise<YouTubeImportView[]> {
  const now = input.now ?? new Date()
  if (input.pending) return listPendingYouTubeImports(input.producerId, now)
  const rows = await prisma.youTubeImport.findMany({
    where: {
      producerId: input.producerId,
      ...(input.ids?.length ? { id: { in: input.ids } } : { beatId: null, expiresAt: { gt: now } }),
    },
    orderBy: { createdAt: 'asc' },
    take: 50,
  })
  return rows.map(shapeYouTubeImport)
}

export async function getOwnedYouTubeImport(
  id: string,
  producerId: string,
): Promise<YouTubeImport | null> {
  return prisma.youTubeImport.findFirst({ where: { id, producerId } })
}

/** IDs the producer has imported before (or already published). */
export async function alreadyImportedVideoIds(
  producerId: string,
  videoIds: string[],
): Promise<Set<string>> {
  if (videoIds.length === 0) return new Set()
  const [imports, beats] = await Promise.all([
    prisma.youTubeImport.findMany({
      where: { producerId, youtubeVideoId: { in: videoIds }, status: { not: 'EXPIRED' } },
      select: { youtubeVideoId: true },
    }),
    prisma.beat.findMany({
      where: { producerId, youtubeVideoId: { in: videoIds } },
      select: { youtubeVideoId: true },
    }),
  ])
  const out = new Set<string>()
  for (const row of imports) out.add(row.youtubeVideoId)
  for (const row of beats) if (row.youtubeVideoId) out.add(row.youtubeVideoId)
  return out
}

export async function createYouTubeImportRows(input: {
  producerId: string
  channelId: string
  videos: YouTubeVideo[]
  rightsConfirmedAt: Date
  now?: Date
}) {
  const now = input.now ?? input.rightsConfirmedAt
  const expiresAt = new Date(now.getTime() + YOUTUBE_IMPORT_TTL_MS)
  return prisma.$transaction(
    input.videos.map(video =>
      prisma.youTubeImport.create({
        data: {
          producerId: input.producerId,
          youtubeVideoId: video.videoId,
          channelId: input.channelId,
          title: video.title,
          thumbnailUrl: video.thumbnailUrl,
          status: 'QUEUED',
          rightsConfirmedAt: input.rightsConfirmedAt,
          expiresAt,
        },
      }),
    ),
  )
}

/** True when any published Beat still points at one of the import's files. */
export async function importFilesReferencedByBeat(input: {
  audioKey?: string | null
  artKey?: string | null
  sourceKey?: string | null
}): Promise<boolean> {
  const keys = [input.audioKey, input.artKey, input.sourceKey].filter(
    (key): key is string => Boolean(key),
  )
  if (keys.length === 0) return false
  const count = await prisma.beat.count({
    where: {
      OR: keys.flatMap(key => [{ audioKey: key }, { artKey: key }]),
    },
  })
  return count > 0
}

async function deleteIfPresent(bucket: string, key: string | null | undefined): Promise<void> {
  if (!key) return
  try {
    await deleteObject({ bucket, key })
  } catch {
    // Object may already be gone; cleanup is best-effort and idempotent.
  }
}

/** Discard an unpublished import immediately, never touching beat files. */
export async function discardYouTubeImport(
  id: string,
  producerId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const row = await getOwnedYouTubeImport(id, producerId)
  if (!row) return { ok: false, status: 404, error: 'Import not found' }
  if (row.beatId) return { ok: false, status: 409, error: 'Published beats cannot be discarded' }
  if (
    await importFilesReferencedByBeat({
      audioKey: row.audioKey,
      artKey: row.artKey,
      sourceKey: row.sourceKey,
    })
  ) {
    return { ok: false, status: 409, error: 'This file is used by a published beat' }
  }
  if (row.audioKey && keyBelongsTo(row.audioKey, 'audio', producerId)) {
    await deleteIfPresent(BUCKET_AUDIO, row.audioKey)
  }
  if (row.sourceKey && keyBelongsTo(row.sourceKey, 'imports', producerId)) {
    await deleteIfPresent(BUCKET_AUDIO, row.sourceKey)
  }
  if (row.artKey && keyBelongsTo(row.artKey, 'artwork', producerId)) {
    await deleteIfPresent(BUCKET_ARTWORK, row.artKey)
  }
  await prisma.youTubeImport.delete({ where: { id: row.id } })
  return { ok: true }
}

export async function fallbackSourceReady(sourceKey: string): Promise<boolean> {
  return objectExists(BUCKET_AUDIO, sourceKey)
}

export { YOUTUBE_IMPORT_TTL_MS }
