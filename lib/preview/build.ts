import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prisma } from '../prisma.ts'
import { BUCKET_AUDIO, deleteObject, getObjectBytes, putObject } from '../storage.ts'
import {
  computePeaksFromWavBuffer,
  decodeFullPreviewWav,
  wavToFlac,
  withMediaTempDir,
} from './audio-tools.ts'
import { clearBeatPlaybackArtifacts } from './artifacts.ts'
import { PREVIEW_PREFIX } from './config.ts'
import { ensurePreviewVariant } from './variants.ts'

export function previewBaseKey(producerId: string, beatId: string): string {
  // Versioned `full/` namespace keeps pre-staged renders separate from old 60s keys.
  return `${PREVIEW_PREFIX}/${producerId}/${beatId}/full/base.flac`
}

function audioExt(key: string): string {
  const ext = key.includes('.') ? key.split('.').pop()!.toLowerCase() : 'mp3'
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'mp3'
}

export type BuildPreviewResult = {
  beatId: string
  previewKey: string
  sourceDurationSec: number
  peaks: number[]
}

/**
 * Build the private full-length FLAC base from the master in R2, then render
 * the pinned slot 0 watermarked variant BEFORE marking the beat READY. A beat
 * is only playable once slot 0 exists, so listeners never wait for audiowmark.
 * On any failure the beat is marked FAILED and previewKey is cleared.
 */
export async function buildPreviewForBeat(beatId: string): Promise<BuildPreviewResult> {
  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    select: { id: true, producerId: true, audioKey: true, previewKey: true },
  })
  if (!beat) throw new Error(`Beat ${beatId} not found`)
  const oldPreviewKey = beat.previewKey

  try {
    const master = await getObjectBytes(BUCKET_AUDIO, beat.audioKey)
    const key = previewBaseKey(beat.producerId, beat.id)

    const result = await withMediaTempDir(async dir => {
      const input = join(dir, `master.${audioExt(beat.audioKey)}`)
      const wav = join(dir, 'preview.wav')
      const flac = join(dir, 'preview.flac')
      await writeFile(input, master)

      const { sourceDurationSec } = await decodeFullPreviewWav({
        input,
        outputWav: wav,
      })
      await wavToFlac(wav, flac)
      const peaks = computePeaksFromWavBuffer(await readFile(wav))
      const flacBytes = await readFile(flac)
      await putObject(BUCKET_AUDIO, key, flacBytes, 'audio/flac')
      return { sourceDurationSec, peaks }
    })

    // Old session renders/variants contain stale audio and must not be served.
    await clearBeatPlaybackArtifacts(beat.id)

    // Pre-render pinned slot 0 before publishing READY — zero listener wait.
    await ensurePreviewVariant({
      beat: {
        id: beat.id,
        producerId: beat.producerId,
        previewKey: key,
        previewStatus: 'READY',
      },
      slot: 0,
    })

    await prisma.beat.update({
      where: { id: beat.id },
      data: {
        previewKey: key,
        previewStatus: 'READY',
        previewError: null,
        previewUpdatedAt: new Date(),
        peaks: result.peaks,
      },
    })

    if (oldPreviewKey && oldPreviewKey !== key) {
      await deleteObject({ bucket: BUCKET_AUDIO, key: oldPreviewKey }).catch(error =>
        console.warn(`Could not delete old preview ${oldPreviewKey}:`, error)
      )
    }

    return { beatId: beat.id, previewKey: key, ...result }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Preview build failed'
    await prisma.beat
      .update({
        where: { id: beat.id },
        data: {
          previewKey: null,
          previewStatus: 'FAILED',
          previewError: message.slice(0, 500),
          previewUpdatedAt: new Date(),
        },
      })
      .catch(() => {})
    throw error
  }
}

/** Fire-and-forget from upload/edit routes; the cron worker retries PENDING. */
export function queuePreviewBuild(beatId: string): void {
  void buildPreviewForBeat(beatId).catch(error => {
    console.error(`Preview build failed for ${beatId}:`, error)
  })
}

/** Cron/backfill entry point: build pending previews with bounded concurrency. */
export async function processPendingPreviews(
  options: number | { limit?: number; concurrency?: number } = {}
): Promise<{
  built: string[]
  failed: Array<{ beatId: string; error: string }>
}> {
  const limit = typeof options === 'number' ? options : options.limit ?? 20
  const concurrency = Math.max(
    1,
    Math.min(8, typeof options === 'number' ? 4 : options.concurrency ?? 4)
  )
  const rows = await prisma.beat.findMany({
    where: { previewStatus: 'PENDING' },
    orderBy: [{ createdAt: 'asc' }],
    take: Math.max(1, Math.min(limit, 100)),
    select: { id: true },
  })
  const built: string[] = []
  const failed: Array<{ beatId: string; error: string }> = []
  let next = 0
  const worker = async () => {
    while (true) {
      const index = next++
      const row = rows[index]
      if (!row) return
      try {
        await buildPreviewForBeat(row.id)
        built.push(row.id)
      } catch (error) {
        failed.push({
          beatId: row.id,
          error: error instanceof Error ? error.message : 'Preview build failed',
        })
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, rows.length) }, () => worker())
  )
  return { built, failed }
}
