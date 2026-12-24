import { join } from 'node:path'
import { decodeToWav, runBinary, withMediaTempDir } from './audio-tools.ts'

/**
 * Inaudible forensic audio watermarking via audiowmark (blind, 128-bit payload).
 * Key material stays on the server; the payload is a per-playback-session hex id.
 *
 * This module intentionally fails closed: if audiowmark or its key is missing,
 * no preview is served. Never fall back to an unmarked copy in production.
 */

const AUDIOWMARK = process.env.AUDIOWMARK_PATH?.trim() || 'audiowmark'
const WATERMARK_STRENGTH = process.env.AUDIOWMARK_STRENGTH?.trim() || '10'
const HEX_128 = /^[0-9a-f]{32}$/i

function keyPath(): string {
  const key = process.env.AUDIOWMARK_KEY_PATH?.trim()
  if (!key) {
    throw new Error('AUDIOWMARK_KEY_PATH is not configured — refusing to serve unwatermarked previews')
  }
  return key
}

export function isValidWatermarkPayload(payload: string): boolean {
  return HEX_128.test(payload)
}

export async function addForensicWatermark(options: {
  input: string
  output: string
  payloadHex: string
}): Promise<void> {
  const payload = options.payloadHex.toLowerCase()
  if (!isValidWatermarkPayload(payload)) {
    throw new Error('Forensic watermark payload must be a 128-bit hex string')
  }
  await runBinary(AUDIOWMARK, [
    'add',
    '--key',
    keyPath(),
    '--strength',
    WATERMARK_STRENGTH,
    options.input,
    options.output,
    payload,
  ])
}

async function scan(filePath: string): Promise<string[]> {
  const { stdout, stderr } = await runBinary(AUDIOWMARK, ['get', '--key', keyPath(), filePath])
  const text = `${stdout.toString('utf8')}\n${stderr.toString('utf8')}`
  const found = new Set<string>()
  for (const match of text.matchAll(/\b[0-9a-fA-F]{32}\b/g)) {
    found.add(match[0].toLowerCase())
  }
  return Array.from(found)
}

/**
 * Decode all 128-bit payloads audiowmark reports from a leaked audio file.
 * Leaks often arrive as M4A/MP4/Ogg; audiowmark only reads WAV/FLAC/MP3, so
 * unsupported containers are normalized through ffmpeg and retried.
 */
export async function extractForensicWatermarks(audioPath: string): Promise<string[]> {
  try {
    return await scan(audioPath)
  } catch (directError) {
    try {
      return await withMediaTempDir(async dir => {
        const wav = join(dir, 'leak.wav')
        await decodeToWav(audioPath, wav)
        return scan(wav)
      })
    } catch {
      throw directError
    }
  }
}
