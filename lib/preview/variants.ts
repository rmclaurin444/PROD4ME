import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PreviewVariant } from '@prisma/client'
import { prisma } from '../prisma.ts'
import {
  BUCKET_AUDIO,
  getObjectBytes,
  objectExists,
  putObject,
} from '../storage.ts'
import {
  decodeToWav,
  encodePreviewM4a,
  withMediaTempDir,
} from './audio-tools.ts'
import { PLAYBACK_VARIANT_DAYS, PREVIEW_MIME } from './config.ts'
import { addForensicWatermark } from './watermark.ts'
import {
  previewVariantObjectKey,
  previewVariantPayload,
} from './variant-keys.ts'

export class PreviewUnavailableError extends Error {
  status: number
  constructor(message: string, status = 503) {
    super(message)
    this.name = 'PreviewUnavailableError'
    this.status = status
  }
}

export type VariantBeat = {
  id: string
  producerId: string
  previewKey: string | null
  previewStatus: 'PENDING' | 'READY' | 'FAILED'
}

/** Return a cached variant only if its row is valid and its R2 object exists. */
export async function getCachedPreviewVariant(options: {
  beatId: string
  slot: number
  now?: Date
}): Promise<PreviewVariant | null> {
  const now = options.now ?? new Date()
  const row = await prisma.previewVariant.findUnique({
    where: { beatId_slot: { beatId: options.beatId, slot: options.slot } },
  })
  if (!row) return null
  if (row.expiresAt !== null && row.expiresAt <= now) return null
  if (!(await objectExists(BUCKET_AUDIO, row.objectKey))) return null
  return row
}

/**
 * Return the cached watermarked render for this beat + variant slot, creating
 * it once if needed. Slot 0 is pinned (expiresAt = null) because it is
 * pre-rendered before READY and is the zero-wait fallback for cold slots.
 */
export async function ensurePreviewVariant(options: {
  beat: VariantBeat
  slot: number
  now?: Date
}): Promise<PreviewVariant> {
  const { beat, slot } = options
  const now = options.now ?? new Date()
  if (beat.previewStatus !== 'READY' || !beat.previewKey) {
    throw new PreviewUnavailableError('Preview is still processing', 503)
  }

  const existing = await prisma.previewVariant.findUnique({
    where: { beatId_slot: { beatId: beat.id, slot } },
  })
  const payload = existing?.watermarkId ?? previewVariantPayload(beat.id, slot)
  const objectKey =
    existing?.objectKey ?? previewVariantObjectKey(beat.producerId, beat.id, slot)
  const expiresAt =
    slot === 0
      ? null
      : new Date(now.getTime() + PLAYBACK_VARIANT_DAYS * 24 * 60 * 60 * 1000)

  if (
    existing &&
    (existing.expiresAt === null || existing.expiresAt > now) &&
    (await objectExists(BUCKET_AUDIO, existing.objectKey))
  ) {
    return existing
  }

  if (await objectExists(BUCKET_AUDIO, objectKey)) {
    return prisma.previewVariant.upsert({
      where: { beatId_slot: { beatId: beat.id, slot } },
      create: { beatId: beat.id, slot, watermarkId: payload, objectKey, expiresAt },
      update: { watermarkId: payload, objectKey, expiresAt },
    })
  }

  let baseBytes: Buffer
  try {
    baseBytes = await getObjectBytes(BUCKET_AUDIO, beat.previewKey)
  } catch (error) {
    console.error('Preview base missing:', beat.previewKey, error)
    throw new PreviewUnavailableError('Preview is unavailable', 503)
  }

  const marked = await withMediaTempDir(async dir => {
    const baseFlac = join(dir, 'base.flac')
    const baseWav = join(dir, 'base.wav')
    const markedWav = join(dir, 'marked.wav')
    const outputM4a = join(dir, 'output.m4a')
    await writeFile(baseFlac, baseBytes)
    await decodeToWav(baseFlac, baseWav)
    await addForensicWatermark({
      input: baseWav,
      output: markedWav,
      payloadHex: payload,
    })
    await encodePreviewM4a(markedWav, outputM4a)
    return readFile(outputM4a)
  })

  await putObject(BUCKET_AUDIO, objectKey, marked, PREVIEW_MIME)
  return prisma.previewVariant.upsert({
    where: { beatId_slot: { beatId: beat.id, slot } },
    create: { beatId: beat.id, slot, watermarkId: payload, objectKey, expiresAt },
    update: { watermarkId: payload, objectKey, expiresAt },
  })
}
