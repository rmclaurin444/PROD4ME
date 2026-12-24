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

/**
 * Return the cached watermarked render for this beat + variant slot, creating
 * it once if needed. All sessions mapped to the same slot share the R2 object;
 * a leak decodes to the slot payload and narrows to that cohort of sessions.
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
  const expiresAt = new Date(now.getTime() + PLAYBACK_VARIANT_DAYS * 24 * 60 * 60 * 1000)

  if (existing && existing.expiresAt > now && (await objectExists(BUCKET_AUDIO, existing.objectKey))) {
    return existing
  }

  // Object already exists (e.g. row expired or was lost, or a concurrent
  // request just uploaded it): reuse it without another audiowmark render.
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
