import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PlaybackSession } from '@prisma/client'
import { prisma } from '../prisma.ts'
import {
  BUCKET_AUDIO,
  getObjectBytes,
  objectExists,
  presignDownload,
  putObject,
} from '../storage.ts'
import {
  decodeToWav,
  encodePreviewM4a,
  withMediaTempDir,
} from './audio-tools.ts'
import {
  PLAYBACK_ARTIFACT_DAYS,
  PLAYBACK_URL_TTL_SECONDS,
  PREVIEW_MIME,
  PREVIEW_PREFIX,
} from './config.ts'
import { addForensicWatermark } from './watermark.ts'

export class PreviewUnavailableError extends Error {
  status: number
  constructor(message: string, status = 503) {
    super(message)
    this.name = 'PreviewUnavailableError'
    this.status = status
  }
}

export type PlaybackBeat = {
  id: string
  producerId: string
  previewKey: string | null
  previewStatus: 'PENDING' | 'READY' | 'FAILED'
}

export function watermarkedArtifactKey(
  producerId: string,
  beatId: string,
  watermarkId: string
): string {
  return `${PREVIEW_PREFIX}/${producerId}/${beatId}/wm/${watermarkId}.m4a`
}

/**
 * Return a short-lived URL for this session's watermarked copy of the beat.
 * One deterministic render per (session, beat) is cached in R2 and reused;
 * the embedded payload is always `session.watermarkId`.
 */
export async function getOrCreateWatermarkedUrl(options: {
  session: PlaybackSession
  beat: PlaybackBeat
  now?: Date
}): Promise<{ url: string; reused: boolean }> {
  const { session, beat } = options
  const now = options.now ?? new Date()
  if (beat.previewStatus !== 'READY' || !beat.previewKey) {
    throw new PreviewUnavailableError('Preview is still processing', 503)
  }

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

  let baseBytes: Buffer
  try {
    baseBytes = await getObjectBytes(BUCKET_AUDIO, beat.previewKey)
  } catch (error) {
    console.error('Preview base missing:', beat.previewKey, error)
    throw new PreviewUnavailableError('Preview is unavailable', 503)
  }

  const objectKey = watermarkedArtifactKey(beat.producerId, beat.id, session.watermarkId)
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
      payloadHex: session.watermarkId,
    })
    await encodePreviewM4a(markedWav, outputM4a)
    return readFile(outputM4a)
  })

  await putObject(BUCKET_AUDIO, objectKey, marked, PREVIEW_MIME)
  const expiresAt = new Date(now.getTime() + PLAYBACK_ARTIFACT_DAYS * 24 * 60 * 60 * 1000)
  await prisma.playbackArtifact.upsert({
    where: { sessionId_beatId: { sessionId: session.id, beatId: beat.id } },
    create: { sessionId: session.id, beatId: beat.id, objectKey, expiresAt },
    update: { objectKey, createdAt: now, expiresAt },
  })

  const url = await presignDownload(BUCKET_AUDIO, objectKey, PLAYBACK_URL_TTL_SECONDS)
  return { url, reused: false }
}
