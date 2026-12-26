import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { YouTubeImport } from '@prisma/client'
import { prisma } from '../prisma.ts'
import {
  BUCKET_ARTWORK,
  BUCKET_AUDIO,
  buildKey,
  deleteObject,
  getObjectBuffer,
  headObject,
  keyBelongsTo,
  objectExists,
  putObject,
} from '../storage.ts'
import { MAX_YOUTUBE_DURATION_SEC } from './eligibility.ts'
import { MAX_IMPORT_SOURCE_BYTES } from './limits.ts'
import {
  MAX_AUDIO_BYTES,
  computePeaksForFile,
  downloadLargestThumbnail,
  downloadYouTubeAudio,
  probeDurationSec,
  transcodeToMp3,
  type ProcessRunner,
} from './download.ts'

const MAX_AUDIO_KEY_BYTES = MAX_AUDIO_BYTES

async function safeDeleteObject(bucket: string, key: string): Promise<void> {
  try {
    await deleteObject({ bucket, key })
  } catch {
    // cleanup is best-effort
  }
}

async function markFallback(
  row: YouTubeImport,
  code: string,
  message: string,
  options: { artKey?: string | null; discardAudioKey?: string | null } = {},
): Promise<void> {
  if (options.discardAudioKey && keyBelongsTo(options.discardAudioKey, 'audio', row.producerId)) {
    await safeDeleteObject(BUCKET_AUDIO, options.discardAudioKey)
  }
  await prisma.youTubeImport.update({
    where: { id: row.id },
    data: {
      status: 'FALLBACK_REQUIRED',
      errorCode: code,
      errorMessage: message,
      audioKey: null,
      ...(options.artKey !== undefined ? { artKey: options.artKey } : {}),
    },
  })
}

async function ensureArtwork(row: YouTubeImport): Promise<string | null> {
  if (row.artKey && keyBelongsTo(row.artKey, 'artwork', row.producerId)) {
    if (await objectExists(BUCKET_ARTWORK, row.artKey)) return row.artKey
  }
  const image = await downloadLargestThumbnail({
    videoId: row.youtubeVideoId,
    storedUrl: row.thumbnailUrl,
  })
  if (!image) {
    return row.artKey && (await objectExists(BUCKET_ARTWORK, row.artKey)) ? row.artKey : null
  }
  const existingUsable =
    row.artKey && keyBelongsTo(row.artKey, 'artwork', row.producerId) ? row.artKey : null
  const key = existingUsable ?? buildKey('artwork', row.producerId, image.extension)
  if (!existingUsable) {
    await prisma.youTubeImport.update({ where: { id: row.id }, data: { artKey: key } })
  }
  if (!(await objectExists(BUCKET_ARTWORK, key))) {
    await putObject(BUCKET_ARTWORK, key, image.buffer, image.contentType)
  }
  return key
}

async function ensureArtworkSafe(row: YouTubeImport): Promise<string | null> {
  try {
    return await ensureArtwork(row)
  } catch (error) {
    console.error('YouTube import artwork failed:', row.id, error instanceof Error ? error.message : error)
    return row.artKey && keyBelongsTo(row.artKey, 'artwork', row.producerId)
      ? row.artKey
      : null
  }
}

async function ensureAudioKey(row: YouTubeImport, ext: string): Promise<string> {
  if (row.audioKey && keyBelongsTo(row.audioKey, 'audio', row.producerId)) {
    if (row.audioKey.endsWith(`.${ext}`)) return row.audioKey
  }
  const key = buildKey('audio', row.producerId, ext)
  await prisma.youTubeImport.update({ where: { id: row.id }, data: { audioKey: key } })
  return key
}

async function processYouTubeDownload(
  row: YouTubeImport,
  tempDir: string,
  artKey: string | null,
  runner?: ProcessRunner,
): Promise<void> {
  const download = await downloadYouTubeAudio({
    videoId: row.youtubeVideoId,
    tempDir,
    runner,
  })
  if (!download.ok) {
    await markFallback(row, download.code, download.message, { artKey })
    return
  }
  const inputDuration = await probeDurationSec(download.filePath, runner)
  if (
    inputDuration === null ||
    inputDuration <= 0 ||
    inputDuration > MAX_YOUTUBE_DURATION_SEC
  ) {
    await markFallback(row, 'over_8_minutes', 'Video is longer than 8 minutes or duration could not be read', {
      artKey,
    })
    return
  }
  const outputPath = path.join(tempDir, 'output.mp3')
  const converted = await transcodeToMp3({ inputPath: download.filePath, outputPath, runner })
  if (!converted.ok) {
    await markFallback(row, converted.code, converted.message, { artKey })
    return
  }
  let outputSize = 0
  try {
    outputSize = fs.statSync(outputPath).size
  } catch {
    await markFallback(row, 'output_missing', 'Converted MP3 was missing', { artKey })
    return
  }
  if (outputSize <= 0 || outputSize > MAX_AUDIO_KEY_BYTES) {
    await markFallback(row, 'audio_too_large', 'Converted MP3 exceeds 100MB', { artKey })
    return
  }
  const outputDuration = await probeDurationSec(outputPath, runner)
  if (
    outputDuration === null ||
    outputDuration <= 0 ||
    outputDuration > MAX_YOUTUBE_DURATION_SEC
  ) {
    await markFallback(row, 'over_8_minutes', 'Converted audio is longer than 8 minutes', { artKey })
    return
  }
  const peaks = await computePeaksForFile(outputPath, runner)
  if (!peaks) {
    await markFallback(row, 'peaks_failed', 'Could not compute audio peaks', { artKey })
    return
  }
  const audioKey = await ensureAudioKey(row, 'mp3')
  if (!(await objectExists(BUCKET_AUDIO, audioKey))) {
    await putObject(BUCKET_AUDIO, audioKey, fs.readFileSync(outputPath), 'audio/mpeg')
  }
  await prisma.youTubeImport.update({
    where: { id: row.id },
    data: {
      status: 'READY',
      errorCode: null,
      errorMessage: null,
      audioKey,
      artKey,
      peaks,
      durationSec: Math.round(outputDuration),
    },
  })
}

async function processFallbackSource(
  row: YouTubeImport,
  tempDir: string,
  artKey: string | null,
  runner?: ProcessRunner,
): Promise<void> {
  const sourceKey = row.sourceKey
  if (!sourceKey || !keyBelongsTo(sourceKey, 'imports', row.producerId)) {
    await markFallback(row, 'source_missing', 'Drop an MP3, WAV or MP4 file to continue', { artKey })
    return
  }
  const meta = await headObject(BUCKET_AUDIO, sourceKey)
  if (!meta || meta.size <= 0 || meta.size > MAX_IMPORT_SOURCE_BYTES) {
    await markFallback(row, 'source_invalid', 'Fallback file is missing or too large', { artKey })
    return
  }
  const extension = (sourceKey.split('.').pop() || '').toLowerCase()
  const isVideo = extension === 'mp4' || meta.contentType.toLowerCase() === 'video/mp4'
  const isAllowedAudio =
    extension === 'mp3' || extension === 'wav' || meta.contentType.toLowerCase().startsWith('audio/')
  if (!isVideo && !isAllowedAudio) {
    await markFallback(row, 'unsupported_source', 'Drop an MP3, WAV or MP4 file', { artKey })
    return
  }
  const buffer = await getObjectBuffer(BUCKET_AUDIO, sourceKey)
  if (buffer.length <= 0 || buffer.length > MAX_IMPORT_SOURCE_BYTES) {
    await markFallback(row, 'source_invalid', 'Fallback file is missing or too large', { artKey })
    return
  }
  const inputPath = path.join(tempDir, `source.${extension || (isVideo ? 'mp4' : 'mp3')}`)
  fs.writeFileSync(inputPath, buffer)
  const inputDuration = await probeDurationSec(inputPath, runner)
  if (
    inputDuration === null ||
    inputDuration <= 0 ||
    inputDuration > MAX_YOUTUBE_DURATION_SEC
  ) {
    await markFallback(row, 'over_8_minutes', 'File is longer than 8 minutes or duration could not be read', {
      artKey,
    })
    return
  }

  let finalPath = inputPath
  let finalExt = extension || (isVideo ? 'mp4' : 'mp3')
  let finalContentType = meta.contentType || (isVideo ? 'video/mp4' : 'audio/mpeg')
  if (isVideo) {
    const mp3Path = path.join(tempDir, 'fallback.mp3')
    const converted = await transcodeToMp3({ inputPath, outputPath: mp3Path, runner })
    if (!converted.ok) {
      await markFallback(row, converted.code, converted.message, { artKey })
      return
    }
    finalPath = mp3Path
    finalExt = 'mp3'
    finalContentType = 'audio/mpeg'
  } else {
    if (extension === 'wav') finalExt = 'wav'
    else if (extension === 'mp3') finalExt = 'mp3'
    else finalExt = finalContentType.includes('wav') ? 'wav' : 'mp3'
    if (!finalContentType.startsWith('audio/')) {
      finalContentType = finalExt === 'wav' ? 'audio/wav' : 'audio/mpeg'
    }
  }
  const finalStat = fs.statSync(finalPath)
  if (finalStat.size <= 0 || finalStat.size > MAX_AUDIO_KEY_BYTES) {
    await markFallback(row, 'audio_too_large', 'Final audio exceeds 100MB', { artKey })
    return
  }
  const finalDuration = await probeDurationSec(finalPath, runner)
  if (
    finalDuration === null ||
    finalDuration <= 0 ||
    finalDuration > MAX_YOUTUBE_DURATION_SEC
  ) {
    await markFallback(row, 'over_8_minutes', 'Final audio is longer than 8 minutes', { artKey })
    return
  }
  const peaks = await computePeaksForFile(finalPath, runner)
  if (!peaks) {
    await markFallback(row, 'peaks_failed', 'Could not compute audio peaks', { artKey })
    return
  }
  const audioKey = await ensureAudioKey(row, finalExt)
  if (!(await objectExists(BUCKET_AUDIO, audioKey))) {
    await putObject(BUCKET_AUDIO, audioKey, fs.readFileSync(finalPath), finalContentType)
  }
  await prisma.youTubeImport.update({
    where: { id: row.id },
    data: {
      status: 'READY',
      errorCode: null,
      errorMessage: null,
      audioKey,
      artKey,
      sourceKey: null,
      peaks,
      durationSec: Math.round(finalDuration),
    },
  })
  await safeDeleteObject(BUCKET_AUDIO, sourceKey)
}

/**
 * Worker entry for one import job. Idempotent: READY imports return without
 * creating files, stored keys are reused before generating new ones, and the
 * local temp directory is always removed.
 */
export async function processYouTubeImport(
  importId: string,
  options: { runner?: ProcessRunner } = {},
): Promise<void> {
  if (process.env.YOUTUBE_IMPORT_ENABLED !== '1') return
  const row = await prisma.youTubeImport.findUnique({ where: { id: importId } })
  if (!row) return
  if (row.status === 'EXPIRED' || row.beatId) return
  if (row.status === 'READY') {
    if (row.audioKey && (await objectExists(BUCKET_AUDIO, row.audioKey))) return
  }
  if (row.status !== 'QUEUED' && row.status !== 'PROCESSING') return

  await prisma.youTubeImport.updateMany({
    where: { id: row.id, status: { in: ['QUEUED', 'PROCESSING'] } },
    data: { status: 'PROCESSING', errorCode: null, errorMessage: null },
  })
  const current = await prisma.youTubeImport.findUnique({ where: { id: importId } })
  if (!current || current.beatId || current.status === 'EXPIRED') return

  const tempRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'p4m-youtube-import-'))
  try {
    const artKey = await ensureArtworkSafe(current)
    if (current.sourceKey) {
      await processFallbackSource(current, tempRoot, artKey, options.runner)
    } else {
      await processYouTubeDownload(current, tempRoot, artKey, options.runner)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Import failed'
    const latest = await prisma.youTubeImport.findUnique({ where: { id: importId } })
    if (latest && latest.status !== 'READY' && latest.status !== 'EXPIRED' && !latest.beatId) {
      await markFallback(latest, 'import_failed', message)
    }
  } finally {
    await fs.promises.rm(tempRoot, { recursive: true, force: true }).catch(() => {})
  }
}
