import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { computePeaksFromFloat32Buffer } from '../audio-peaks.ts'
import { extensionFromMime } from '../storage.ts'
import { MAX_YOUTUBE_DURATION_SEC } from './eligibility.ts'

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024
export const MAX_THUMBNAIL_BYTES = 25 * 1024 * 1024
export const DEFAULT_PROCESS_TIMEOUT_MS = 180_000

export type RunResult = {
  code: number | null
  signal: string | null
  timedOut: boolean
  stdout: Buffer
  stderr: string
}

export type ProcessRunner = (
  command: string,
  args: string[],
  options?: { timeoutMs?: number; maxStdoutBytes?: number },
) => Promise<RunResult>

function processTimeoutMs(): number {
  const raw = process.env.YOUTUBE_IMPORT_PROCESS_TIMEOUT_MS
  if (!raw) return DEFAULT_PROCESS_TIMEOUT_MS
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_PROCESS_TIMEOUT_MS
}

function killTree(pid: number | undefined): void {
  if (!pid) return
  try {
    if (process.platform === 'win32') process.kill(pid, 'SIGKILL')
    else process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // already gone
    }
  }
}

/** Spawn without a shell; kill the process group on timeout and cap output. */
export const runCommand: ProcessRunner = (command, args, options = {}) => {
  const timeoutMs = options.timeoutMs ?? processTimeoutMs()
  const maxStdoutBytes = options.maxStdoutBytes ?? 8 * 1024 * 1024
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stdoutChunks: Buffer[] = []
    let stdoutBytes = 0
    let stderr = ''
    let timedOut = false
    let overflowed = false

    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid)
    }, timeoutMs)

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length
      if (stdoutBytes > maxStdoutBytes) {
        overflowed = true
        killTree(child.pid)
        return
      }
      stdoutChunks.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 64_000) stderr += chunk.toString()
    })
    child.on('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      resolve({
        code,
        signal,
        timedOut: timedOut || overflowed,
        stdout: Buffer.concat(stdoutChunks),
        stderr,
      })
    })
  })
}

function commandEnv(envName: string, fallback: string): string {
  const value = process.env[envName]?.trim()
  return value || fallback
}

export function buildYtDlpArgs(input: { videoId: string; outputTemplate: string }): string[] {
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--no-cookies',
    '--no-cookies-from-browser',
    '-f',
    'bestaudio/best',
    '--match-filter',
    `duration <= ${MAX_YOUTUBE_DURATION_SEC}`,
    '--max-filesize',
    '100M',
    '--socket-timeout',
    '30',
    '--retries',
    '1',
    '--no-simulate',
    '--print',
    'after_move:filepath',
    '-o',
    input.outputTemplate,
  ]
  if (process.env.BGUTIL_POT_BASE_URL?.trim()) {
    args.push(
      '--extractor-args',
      `youtubepot-bgutilhttp:base_url=${process.env.BGUTIL_POT_BASE_URL.trim()}`,
    )
  }
  if (process.env.BGUTIL_POT_SERVER_HOME?.trim()) {
    args.push(
      '--extractor-args',
      `youtubepot-bgutilscript:server_home=${process.env.BGUTIL_POT_SERVER_HOME.trim()}`,
    )
  }
  if (process.env.YOUTUBE_PLAYER_CLIENT?.trim()) {
    args.push('--extractor-args', `youtube:player-client=${process.env.YOUTUBE_PLAYER_CLIENT.trim()}`)
  }
  const pluginDirs = (process.env.YTDLP_PLUGIN_DIRS || '')
    .split(':')
    .map(value => value.trim())
    .filter(Boolean)
  for (const dir of pluginDirs) args.push('--plugin-dirs', dir)
  const runtimesRaw = process.env.YTDLP_JS_RUNTIMES ?? `node:${process.execPath}`
  for (const runtime of runtimesRaw
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)) {
    args.push('--js-runtimes', runtime)
  }
  if (process.env.YTDLP_PROXY?.trim()) {
    args.push('--proxy', process.env.YTDLP_PROXY.trim())
  }
  args.push(`https://www.youtube.com/watch?v=${encodeURIComponent(input.videoId)}`)
  return args
}

export function buildFfmpegMp3Args(inputPath: string, outputPath: string): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    '-i',
    inputPath,
    '-vn',
    '-map',
    '0:a:0',
    '-codec:a',
    'libmp3lame',
    '-b:a',
    '320k',
    '-f',
    'mp3',
    outputPath,
  ]
}

export function buildFfmpegPeaksArgs(inputPath: string): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-i',
    inputPath,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '8000',
    '-f',
    'f32le',
    'pipe:1',
  ]
}

function findDownloadedFile(attemptDir: string, stdout: string): string | null {
  const printed = stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && line.includes('source.'))
  for (const candidate of printed.reverse()) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate
    } catch {
      // keep searching
    }
  }
  let entries: string[] = []
  try {
    entries = fs.readdirSync(attemptDir).filter(name => name.startsWith('source.'))
  } catch {
    return null
  }
  return entries.length ? path.join(attemptDir, entries[0]) : null
}

export type DownloadAttempt =
  | { ok: true; filePath: string; attempt: number; bytes: number }
  | { ok: false; code: string; attempt: number; message: string }

/** yt-dlp bestaudio download with one retry; temp attempt dirs are isolated. */
export async function downloadYouTubeAudio(input: {
  videoId: string
  tempDir: string
  runner?: ProcessRunner
}): Promise<DownloadAttempt> {
  const runner = input.runner ?? runCommand
  const ytdlp = commandEnv('YTDLP_PATH', 'yt-dlp')
  let lastCode = 'download_failed'
  let lastMessage = 'Download failed'
  for (let attempt = 1; attempt <= 2; attempt++) {
    const attemptDir = path.join(input.tempDir, `attempt-${attempt}`)
    fs.mkdirSync(attemptDir, { recursive: true })
    let keepAttempt = false
    try {
      const result = await runner(
        ytdlp,
        buildYtDlpArgs({
          videoId: input.videoId,
          outputTemplate: path.join(attemptDir, 'source.%(ext)s'),
        }),
      )
      if (result.timedOut) {
        lastCode = 'download_timeout'
        lastMessage = 'Download timed out'
        continue
      }
      if (result.code !== 0) {
        lastCode = 'download_failed'
        lastMessage = result.stderr.split(/\r?\n/).filter(Boolean).slice(-1)[0] || 'Download failed'
        continue
      }
      const filePath = findDownloadedFile(attemptDir, result.stdout.toString('utf8'))
      if (!filePath) {
        lastCode = 'download_failed'
        lastMessage = 'Downloaded file missing'
        continue
      }
      const bytes = fs.statSync(filePath).size
      if (bytes <= 0) {
        lastCode = 'download_failed'
        lastMessage = 'Downloaded file was empty'
        continue
      }
      if (bytes > MAX_AUDIO_BYTES) {
        return { ok: false, code: 'audio_too_large', attempt, message: 'Audio file exceeds 100MB' }
      }
      keepAttempt = true
      return { ok: true, filePath, attempt, bytes }
    } finally {
      if (!keepAttempt) {
        fs.rmSync(attemptDir, { recursive: true, force: true })
      }
    }
  }
  return { ok: false, code: lastCode, attempt: 2, message: lastMessage }
}

export async function probeDurationSec(
  filePath: string,
  runner: ProcessRunner = runCommand,
): Promise<number | null> {
  const ffprobe = commandEnv('FFPROBE_PATH', 'ffprobe')
  const result = await runner(ffprobe, [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ])
  if (result.timedOut || result.code !== 0) return null
  const duration = Number(result.stdout.toString('utf8').trim())
  return Number.isFinite(duration) ? duration : null
}

export async function transcodeToMp3(input: {
  inputPath: string
  outputPath: string
  runner?: ProcessRunner
}): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const runner = input.runner ?? runCommand
  const ffmpeg = commandEnv('FFMPEG_PATH', 'ffmpeg')
  const result = await runner(ffmpeg, buildFfmpegMp3Args(input.inputPath, input.outputPath))
  if (result.timedOut) return { ok: false, code: 'transcode_timeout', message: 'Audio conversion timed out' }
  if (result.code !== 0) {
    return {
      ok: false,
      code: 'transcode_failed',
      message: result.stderr.split(/\r?\n/).filter(Boolean).slice(-1)[0] || 'Audio conversion failed',
    }
  }
  return { ok: true }
}

export async function computePeaksForFile(
  filePath: string,
  runner: ProcessRunner = runCommand,
): Promise<number[] | null> {
  const ffmpeg = commandEnv('FFMPEG_PATH', 'ffmpeg')
  try {
    const result = await runner(ffmpeg, buildFfmpegPeaksArgs(filePath), {
      maxStdoutBytes: 32 * 1024 * 1024,
    })
    if (result.timedOut || result.code !== 0) return null
    return computePeaksFromFloat32Buffer(result.stdout)
  } catch {
    return null
  }
}

export type DownloadedImage = {
  buffer: Buffer
  contentType: string
  extension: string
}

const ALLOWED_THUMBNAIL_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

export function thumbnailCandidates(videoId: string, storedUrl: string | null): string[] {
  const candidates: string[] = []
  if (storedUrl && /^https?:\/\//i.test(storedUrl)) candidates.push(storedUrl)
  candidates.push(
    `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`,
  )
  return Array.from(new Set(candidates))
}

export async function downloadLargestThumbnail(input: {
  videoId: string
  storedUrl: string | null
  fetchImpl?: typeof fetch
}): Promise<DownloadedImage | null> {
  const fetchImpl = input.fetchImpl ?? fetch
  for (const url of thumbnailCandidates(input.videoId, input.storedUrl)) {
    try {
      const response = await fetchImpl(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      })
      if (!response.ok) continue
      const rawType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
      const contentType = rawType === 'image/jpg' ? 'image/jpeg' : rawType
      if (!ALLOWED_THUMBNAIL_TYPES.has(contentType)) continue
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length <= 0 || bytes.length > MAX_THUMBNAIL_BYTES) continue
      return { buffer: bytes, contentType, extension: extensionFromMime(contentType) }
    } catch {
      // try next candidate
    }
  }
  return null
}
