import type { PlaybackSession } from '@prisma/client'
import { prisma } from '../prisma.ts'
import {
  BUCKET_AUDIO,
  objectExists,
  presignDownload,
} from '../storage.ts'
import {
  PLAYBACK_ARTIFACT_DAYS,
  PLAYBACK_URL_TTL_SECONDS,
} from './config.ts'
import {
  ensurePreviewVariant,
  PreviewUnavailableError,
  type VariantBeat,
} from './variants.ts'
import { getPreviewVariantCount, previewVariantSlot } from './variant-keys.ts'

export { PreviewUnavailableError }
export type PlaybackBeat = VariantBeat

/**
 * How many slow audiowmark renders exist for one beat. Sessions map
 * deterministically to a slot, so the first session in a slot renders once
 * and every later session in that cohort reuses the cached R2 object.
 */
const previewVariantCount = getPreviewVariantCount()

/**
 * Return a short-lived URL for this session's watermarked copy of the beat.
 * The render is shared by the session's variant cohort instead of being
 * rebuilt per session. Access still logs the individual session + beat.
 */
export async function getOrCreateWatermarkedUrl(options: {
  session: PlaybackSession
  beat: PlaybackBeat
  now?: Date
}): Promise<{ url: string; reused: boolean }> {
  const { session, beat } = options
  const now = options.now ?? new Date()
  const existing = await prisma.playbackArtifact.findUnique({
    where: { sessionId_beatId: { sessionId: session.id, beatId: beat.id } },
  })
  if (
    existing &&
    existing.expiresAt > now &&
    (await objectExists(BUCKET_AUDIO, existing.objectKey))
  ) {
    const url = await presignDownload(BUCKET_AUDIO, existing.objectKey, PLAYBACK_URL_TTL_SECONDS)
    return { url, reused: true }
  }

  const slot = previewVariantSlot(session.id, beat.id, previewVariantCount)
  const variant = await ensurePreviewVariant({ beat, slot, now })

  const expiresAt = new Date(now.getTime() + PLAYBACK_ARTIFACT_DAYS * 24 * 60 * 60 * 1000)
  await prisma.playbackArtifact.upsert({
    where: { sessionId_beatId: { sessionId: session.id, beatId: beat.id } },
    create: { sessionId: session.id, beatId: beat.id, objectKey: variant.objectKey, expiresAt },
    update: { objectKey: variant.objectKey, createdAt: now, expiresAt },
  })

  const url = await presignDownload(BUCKET_AUDIO, variant.objectKey, PLAYBACK_URL_TTL_SECONDS)
  return { url, reused: false }
}
