import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { prisma } from '../prisma.ts'
import { BUCKET_AUDIO, getObjectBytes, putObject } from '../storage.ts'
import {
  computePeaksFromWavBuffer,
  trimToPreviewWav,
  wavToFlac,
  withMediaTempDir,
} from './audio-tools.ts'
import { clearBeatPlaybackArtifacts } from './artifacts.ts'
import { PREVIEW_PREFIX } from './config.ts'

export function previewBaseKey(producerId: string, beatId: string): string {
  return `${PREVIEW_PREFIX}/${producerId}/${beatId}/base.flac`
}

function audioExt(key: string): string {
  const ext = key.includes('.') ? key.split('.').pop()!.toLowerCase() : 'mp3'
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext : 'mp3'
}

export type BuildPreviewResult = {
  beatId: string
  previewKey: string
  clipSec: number
  sourceDurationSec: number
  peaks: number[]
}

/**
 * Build the private 60s FLAC preview from the master in R2. The master is only
 * read server-side; it is never exposed by a feed URL. On any failure the beat
 * is marked FAILED and previewKey is cleared (no master fallback).
 */
export async function buildPreviewForBeat(beatId: string): Promise<BuildPreviewResult> {
  const beat = await prisma.beat.findUnique({
    where: { id: beatId },
    select: { id: true, producerId: true, audioKey: true, previewStartSec: true },
  })
  if (!beat) throw new Error(`Beat ${beatId} not found`)

  try {
    const master = await getObjectBytes(BUCKET_AUDIO, beat.audioKey)
    const key = previewBaseKey(beat.producerId, beat.id)

    const result = await withMediaTempDir(async dir => {
      const input = join(dir, `master.${audioExt(beat.audioKey)}`)
      const wav = join(dir, 'preview.wav')
      const flac = join(dir, 'preview.flac')
      await writeFile(input, master)

      const { clipSec, sourceDurationSec } = await trimToPreviewWav({
        input,
        outputWav: wav,
        startSec: beat.previewStartSec,
      })
      await wavToFlac(wav, flac)
      const peaks = computePeaksFromWavBuffer(await readFile(wav))
      const flacBytes = await readFile(flac)
      await putObject(BUCKET_AUDIO, key, flacBytes, 'audio/flac')
      return { clipSec, sourceDurationSec, peaks }
    })

    // Old session renders contain stale audio and must not be served again.
    await clearBeatPlaybackArtifacts(beat.id)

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
