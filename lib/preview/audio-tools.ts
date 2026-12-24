import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PREVIEW_FADE_SECONDS, PREVIEW_MAX_SECONDS, PREVIEW_SAMPLE_RATE } from './config.ts'

/**
 * Small server-only media helpers. Preview builds and per-session marking run
 * on Railway (Node runtime) and require `ffmpeg` + `ffprobe` on PATH.
 */

const FFMPEG = process.env.FFMPEG_PATH?.trim() || 'ffmpeg'
const FFPROBE = process.env.FFPROBE_PATH?.trim() || 'ffprobe'
const MEDIA_TIMEOUT_MS = 120_000

export function runBinary(
  command: string,
  args: string[],
  timeoutMs = MEDIA_TIMEOUT_MS
): Promise<{ stdout: Buffer; stderr: Buffer }> {
  return new Promise((resolve, reject) => {
    // Local Windows dev can point AUDIOWMARK_PATH at a .ps1 bridge (WSL/Docker);
    // production uses the real native binary.
    const usePowerShell = process.platform === 'win32' && /\.ps1$/i.test(command)
    const child = usePowerShell
      ? spawn(
          process.env.POWERSHELL_PATH?.trim() || 'powershell.exe',
          ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', command, ...args],
          { stdio: ['ignore', 'pipe', 'pipe'] }
        )
      : spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.on('error', err => {
      clearTimeout(timer)
      reject(new Error(`${command} could not start: ${err.message}`))
    })
    child.on('close', code => {
      clearTimeout(timer)
      const out = Buffer.concat(stdout)
      const errText = Buffer.concat(stderr).toString('utf8').trim()
      if (timedOut) {
        reject(new Error(`${command} timed out after ${timeoutMs}ms`))
        return
      }
      if (code !== 0) {
        reject(new Error(`${command} exited with code ${code}: ${errText.slice(0, 500)}`))
        return
      }
      resolve({ stdout: out, stderr: Buffer.concat(stderr) })
    })
  })
}

export async function withMediaTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'prod4me-media-'))
  try {
    return await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export async function probeDurationSec(file: string): Promise<number> {
  const { stdout } = await runBinary(FFPROBE, [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    file,
  ])
  const value = Number.parseFloat(stdout.toString('utf8').trim())
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Could not read audio duration')
  }
  return value
}

/**
 * Trim a master to at most 60s starting at `startSec`, decode to 16-bit WAV,
 * and apply a short fade-out at the cut so the loop point does not click.
 */
export async function trimToPreviewWav(options: {
  input: string
  outputWav: string
  startSec: number
}): Promise<{ clipSec: number; sourceDurationSec: number }> {
  const sourceDurationSec = await probeDurationSec(options.input)
  const startSec = Math.max(0, Math.min(options.startSec, sourceDurationSec - 0.1))
  if (sourceDurationSec - startSec < 0.5) {
    throw new Error(
      `Preview start ${options.startSec}s is past the audio duration (${sourceDurationSec.toFixed(1)}s)`
    )
  }
  const clipSec = Math.min(PREVIEW_MAX_SECONDS, sourceDurationSec - startSec)
  const fadeSec = Math.min(PREVIEW_FADE_SECONDS, clipSec / 4)
  const fadeStart = Math.max(0, clipSec - fadeSec)

  await runBinary(FFMPEG, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    String(startSec),
    '-i',
    options.input,
    '-t',
    String(clipSec),
    '-vn',
    '-map_metadata',
    '-1',
    '-ac',
    '2',
    '-ar',
    String(PREVIEW_SAMPLE_RATE),
    '-c:a',
    'pcm_s16le',
    '-af',
    `afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeSec.toFixed(3)}`,
    options.outputWav,
  ])
  return { clipSec, sourceDurationSec }
}

/** Lossless compressed base preview (private R2 object, never served directly). */
export async function wavToFlac(inputWav: string, outputFlac: string): Promise<void> {
  await runBinary(FFMPEG, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputWav,
    '-map_metadata',
    '-1',
    '-c:a',
    'flac',
    '-compression_level',
    '5',
    outputFlac,
  ])
}

/** Decode any supported input to the canonical WAV required by audiowmark. */
export async function decodeToWav(input: string, outputWav: string): Promise<void> {
  await runBinary(FFMPEG, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    input,
    '-vn',
    '-map_metadata',
    '-1',
    '-ac',
    '2',
    '-ar',
    String(PREVIEW_SAMPLE_RATE),
    '-c:a',
    'pcm_s16le',
    outputWav,
  ])
}

/** Encode a watermarked WAV as 128 kbps AAC-LC stereo M4A, metadata stripped. */
export async function encodePreviewM4a(inputWav: string, outputM4a: string): Promise<void> {
  await runBinary(FFMPEG, [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    inputWav,
    '-map_metadata',
    '-1',
    '-vn',
    '-ac',
    '2',
    '-ar',
    String(PREVIEW_SAMPLE_RATE),
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    outputM4a,
  ])
}

export async function decodeMonoPcm16(input: string): Promise<Buffer> {
  const { stdout } = await runBinary(FFMPEG, [
    '-v',
    'error',
    '-i',
    input,
    '-f',
    's16le',
    '-ac',
    '1',
    '-ar',
    String(PREVIEW_SAMPLE_RATE),
    'pipe:1',
  ])
  return stdout
}

/**
 * Compute the 128 waveform bars directly from the canonical 16-bit PCM WAV
 * produced by trimToPreviewWav — avoids a second ffmpeg decode process.
 */
export function computePeaksFromWavBuffer(wav: Buffer, bars = 128): number[] {
  if (
    wav.length < 44 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    throw new Error('Invalid WAV buffer')
  }
  let offset = 12
  let channels = 0
  let bits = 0
  let dataStart = -1
  let dataLen = 0
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    const start = offset + 8
    if (id === 'fmt ' && start + 16 <= wav.length) {
      channels = wav.readUInt16LE(start + 2)
      bits = wav.readUInt16LE(start + 14)
    } else if (id === 'data') {
      dataStart = start
      dataLen = Math.min(size, wav.length - start)
      break
    }
    offset = start + size + (size % 2)
  }
  if (dataStart < 0 || channels < 1 || bits !== 16) {
    throw new Error('Expected 16-bit PCM WAV with a data chunk')
  }

  const frameBytes = channels * 2
  const frames = Math.floor(dataLen / frameBytes)
  if (frames === 0) return Array.from({ length: bars }, () => 0)
  const block = Math.floor(frames / bars) || 1
  const stride = Math.max(1, Math.floor(block / 200))
  const peaks: number[] = []
  for (let i = 0; i < bars; i++) {
    let max = 0
    const start = i * block
    const end = Math.min(start + block, frames)
    for (let f = start; f < end; f += stride) {
      const base = dataStart + f * frameBytes
      for (let c = 0; c < channels; c++) {
        const v = Math.abs(wav.readInt16LE(base + c * 2)) / 32768
        if (v > max) max = v
      }
    }
    peaks.push(max)
  }
  const loudest = Math.max(...peaks)
  return loudest > 0
    ? peaks.map(p => Math.round((p / loudest) * 1000) / 1000)
    : peaks.map(() => 0)
}

/** Pure peak extraction for the 128-bar waveform stored on Beat.peaks. */
export function computePeaksFromPcm16(pcm: Buffer, bars = 128): number[] {
  const samples = Math.floor(pcm.length / 2)
  if (samples === 0) return Array.from({ length: bars }, () => 0)
  const block = Math.floor(samples / bars) || 1
  const stride = Math.max(1, Math.floor(block / 200))
  const peaks: number[] = []
  for (let i = 0; i < bars; i++) {
    let max = 0
    const start = i * block
    const end = Math.min(start + block, samples)
    for (let j = start; j < end; j += stride) {
      const v = Math.abs(pcm.readInt16LE(j * 2)) / 32768
      if (v > max) max = v
    }
    peaks.push(max)
  }
  const loudest = Math.max(...peaks)
  return loudest > 0
    ? peaks.map(p => Math.round((p / loudest) * 1000) / 1000)
    : peaks.map(() => 0)
}
