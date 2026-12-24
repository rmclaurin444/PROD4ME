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
  getCachedPreviewVariant,
  PreviewUnavailableError,
  type VariantBeat,
} from './variants.ts'
import { enqueuePreviewWarmJob } from './warm.ts'
import { getPreviewVariantCount, previewVariantSlot } from './variant-keys.ts'

export { PreviewUnavailableError }
export type PlaybackBeat = VariantBeat

/**
 * How many watermark variant cohorts exist for one beat. Slot 0 is always
 * pre-rendered before READY; cold slots fall back to slot 0 immediately and
 * queue a background warm so playback never waits for audiowmark/ffmpeg.
 */
const previewVariantCount = getPreviewVariantCount()

/**
 * Return a short-lived URL for this session's watermarked copy of the beat.
 * Access still logs the individual session + beat.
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

  const desiredSlot = previewVariantSlot(session.id, beat.id, previewVariantCount)
  let variant = await getCachedPreviewVariant({ beatId: beat.id, slot: desiredSlot, now })
  if (!variant) {
    variant = await getCachedPreviewVariant({ beatId: beat.id, slot: 0, now })
    if (!variant) {
      throw new PreviewUnavailableError('Preview is unavailable', 503)
    }
    if (desiredSlot !== 0) {
      // Background queue only — never render/encode in the playback request.
      void enqueuePreviewWarmJob({ beatId: beat.id, slot: desiredSlot }).catch(error =>
        console.warn('Preview warm enqueue failed:', error)
      )
    }
  }

  const expiresAt = new Date(now.getTime() + PLAYBACK_ARTIFACT_DAYS * 24 * 60 * 60 * 1000)
  await prisma.playbackArtifact.upsert({
    where: { sessionId_beatId: { sessionId: session.id, beatId: beat.id } },
    create: { sessionId: session.id, beatId: beat.id, objectKey: variant.objectKey, expiresAt },
    update: { objectKey: variant.objectKey, createdAt: now, expiresAt },
  })

  const url = await presignDownload(BUCKET_AUDIO, variant.objectKey, PLAYBACK_URL_TTL_SECONDS)
  return { url, reused: false }
}
