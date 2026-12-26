#!/usr/bin/env node
/**
 * Worker-side smoke test for YouTube audio import.
 *
 * Run this on the deployed Railway worker (or an identical environment) before
 * building the UI. It proves yt-dlp + the PO-token provider + ffmpeg can fetch
 * several public videos and produce valid 320 kbps MP3s without cookies.
 *
 * Usage:
 *   node scripts/youtube-download-smoke.mjs VIDEO_ID_OR_URL [...more]
 *   YOUTUBE_SMOKE_VIDEOS="id1,id2,id3,id4,id5" node scripts/youtube-download-smoke.mjs
 *
 * Optional environment:
 *   YTDLP_PATH, FFMPEG_PATH, FFPROBE_PATH
 *   YTDLP_PROXY               proxy URL passed to yt-dlp as --proxy (not logged)
 *   BGUTIL_POT_BASE_URL       bgutil HTTP provider base URL, e.g. http://127.0.0.1:4416
 *   BGUTIL_POT_SERVER_HOME    bgutil server directory for the script provider
 *   YTDLP_PLUGIN_DIRS         colon-separated yt-dlp plugin directories
 *   YTDLP_JS_RUNTIMES         comma-separated --js-runtimes values (e.g. node:/usr/local/bin/node)
 *   YOUTUBE_PLAYER_CLIENT     optional yt-dlp YouTube player-client override
 *
 * Every external command receives an argument array and is spawned with
 * shell: false. Temporary files are always removed.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const AUDIO_MAX_BYTES = 100 * 1024 * 1024
const MAX_DURATION_SEC = 8 * 60
const PROCESS_TIMEOUT_MS = 180_000
const YTDLP_PATH = process.env.YTDLP_PATH || 'yt-dlp'
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg'
const FFPROBE_PATH = process.env.FFPROBE_PATH || 'ffprobe'

/** Run a command without a shell and enforce a timeout, killing its process group. */
function run(command, args, { timeoutMs = PROCESS_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      shell: false,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid)
    }, timeoutMs)

    child.stdout.on('data', chunk => {
      if (stdout.length < 1_000_000) stdout += chunk.toString()
    })
    child.stderr.on('data', chunk => {
      if (stderr.length < 1_000_000) stderr += chunk.toString()
    })
    child.on('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      resolve({ code, signal, stdout, stderr, timedOut })
    })
  })
}

function killTree(pid) {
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

function summarize(output, fallback) {
  const lines = output
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
  const last = lines.filter(line => !line.startsWith('WARNING')).slice(-1)[0]
  return last || fallback
}

function parseInputs() {
  const fromArgs = process.argv.slice(2)
  const fromEnv = (process.env.YOUTUBE_SMOKE_VIDEOS || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  return [...fromArgs, ...fromEnv]
}

function normalizeInput(raw) {
  const value = raw.trim()
  if (/^[A-Za-z0-9_-]{6,20}$/.test(value)) {
    return { id: value, url: `https://www.youtube.com/watch?v=${value}` }
  }
  try {
    const parsed = new URL(value)
    const host = parsed.hostname.replace(/^www\./, '')
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0]
      if (id) return { id, url: `https://www.youtube.com/watch?v=${id}` }
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const id = parsed.searchParams.get('v')
      if (id) return { id, url: `https://www.youtube.com/watch?v=${id}` }
      const shorts = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]+)/)
      if (shorts) return { id: shorts[1], url: `https://www.youtube.com/watch?v=${shorts[1]}` }
    }
  } catch {
    // fall through
  }
  return null
}

function providerArgs() {
  const args = []
  if (process.env.BGUTIL_POT_BASE_URL) {
    args.push(
      '--extractor-args',
      `youtubepot-bgutilhttp:base_url=${process.env.BGUTIL_POT_BASE_URL.trim()}`,
    )
  }
  if (process.env.BGUTIL_POT_SERVER_HOME) {
    args.push(
      '--extractor-args',
      `youtubepot-bgutilscript:server_home=${process.env.BGUTIL_POT_SERVER_HOME.trim()}`,
    )
  }
  if (process.env.YOUTUBE_PLAYER_CLIENT) {
    args.push(
      '--extractor-args',
      `youtube:player-client=${process.env.YOUTUBE_PLAYER_CLIENT.trim()}`,
    )
  }
  const pluginDirs = (process.env.YTDLP_PLUGIN_DIRS || '')
    .split(':')
    .map(value => value.trim())
    .filter(Boolean)
  for (const dir of pluginDirs) args.push('--plugin-dirs', dir)
  const jsRuntimes = (process.env.YTDLP_JS_RUNTIMES ?? `node:${process.execPath}`)
    .split(',')
    .map(value => value.trim())
    .filter(Boolean)
  for (const runtime of jsRuntimes) args.push('--js-runtimes', runtime)
  return args
}

async function checkTool(label, command, args) {
  try {
    const result = await run(command, args, { timeoutMs: 15_000 })
    if (result.code !== 0) {
      console.error(`${label}: FAILED (${summarize(result.stderr, `exit ${result.code}`)})`)
      return false
    }
    const version = summarize(result.stdout, 'ok').slice(0, 160)
    console.log(`${label}: ${version}`)
    return true
  } catch (error) {
    console.error(`${label}: NOT FOUND (${error instanceof Error ? error.message : String(error)})`)
    return false
  }
}

async function ffprobe(file) {
  const result = await run(
    FFPROBE_PATH,
    ['-v', 'error', '-show_entries', 'format=duration,size,bit_rate', '-of', 'json', file],
    { timeoutMs: 30_000 },
  )
  if (result.code !== 0) {
    return { ok: false, error: summarize(result.stderr, `ffprobe exit ${result.code}`) }
  }
  try {
    const parsed = JSON.parse(result.stdout)
    const format = parsed.format || {}
    return {
      ok: true,
      durationSec: Number(format.duration),
      bitRate: Number(format.bit_rate),
      size: Number(format.size),
    }
  } catch {
    return { ok: false, error: 'ffprobe returned invalid JSON' }
  }
}

function findDownloaded(attemptDir, stdout) {
  const printed = stdout
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .filter(line => line.includes('source.'))
  for (const candidate of printed.reverse()) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate
    } catch {
      // keep looking
    }
  }
  const entries = fs.readdirSync(attemptDir).filter(name => name.startsWith('source.'))
  return entries.length ? path.join(attemptDir, entries[0]) : null
}

async function fetchAttempt(video, attemptDir, attempt) {
  fs.mkdirSync(attemptDir, { recursive: true })
  const ytdlpArgs = [
    '--no-playlist',
    '--no-warnings',
    '--no-cookies',
    '--no-cookies-from-browser',
    '-f',
    'bestaudio/best',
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
    path.join(attemptDir, 'source.%(ext)s'),
    ...providerArgs(),
  ]
  if (process.env.YTDLP_PROXY) ytdlpArgs.push('--proxy', process.env.YTDLP_PROXY.trim())
  ytdlpArgs.push(video.url)

  const download = await run(YTDLP_PATH, ytdlpArgs)
  if (download.timedOut) {
    return { ok: false, stage: 'download', code: 'download_timeout', attempts: attempt }
  }
  if (download.code !== 0) {
    return {
      ok: false,
      stage: 'download',
      code: 'ytdlp_failed',
      detail: summarize(download.stderr, `exit ${download.code}`),
      attempts: attempt,
    }
  }

  const inputPath = findDownloaded(attemptDir, download.stdout)
  if (!inputPath) {
    return { ok: false, stage: 'download', code: 'missing_downloaded_file', attempts: attempt }
  }
  const inputStat = fs.statSync(inputPath)
  if (inputStat.size <= 0 || inputStat.size > AUDIO_MAX_BYTES) {
    return {
      ok: false,
      stage: 'download',
      code: inputStat.size > AUDIO_MAX_BYTES ? 'audio_too_large' : 'empty_download',
      detail: `${inputStat.size} bytes`,
      attempts: attempt,
    }
  }

  const inputProbe = await ffprobe(inputPath)
  if (!inputProbe.ok) {
    return { ok: false, stage: 'probe', code: 'input_probe_failed', detail: inputProbe.error, attempts: attempt }
  }
  if (!Number.isFinite(inputProbe.durationSec) || inputProbe.durationSec <= 0) {
    return { ok: false, stage: 'probe', code: 'invalid_duration', attempts: attempt }
  }
  if (inputProbe.durationSec > MAX_DURATION_SEC) {
    return {
      ok: false,
      stage: 'eligibility',
      code: 'over_8_minutes',
      detail: `${inputProbe.durationSec.toFixed(1)}s`,
      attempts: attempt,
    }
  }

  const outputPath = path.join(attemptDir, 'output.mp3')
  const transcode = await run(FFMPEG_PATH, [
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
  ])
  if (transcode.timedOut) {
    return { ok: false, stage: 'transcode', code: 'ffmpeg_timeout', attempts: attempt }
  }
  if (transcode.code !== 0) {
    return {
      ok: false,
      stage: 'transcode',
      code: 'ffmpeg_failed',
      detail: summarize(transcode.stderr, `exit ${transcode.code}`),
      attempts: attempt,
    }
  }

  let outputStat
  try {
    outputStat = fs.statSync(outputPath)
  } catch {
    return { ok: false, stage: 'transcode', code: 'missing_mp3', attempts: attempt }
  }
  if (outputStat.size <= 0 || outputStat.size > AUDIO_MAX_BYTES) {
    return { ok: false, stage: 'transcode', code: 'mp3_too_large', detail: `${outputStat.size} bytes`, attempts: attempt }
  }
  const outputProbe = await ffprobe(outputPath)
  if (!outputProbe.ok) {
    return { ok: false, stage: 'probe', code: 'output_probe_failed', detail: outputProbe.error, attempts: attempt }
  }

  return {
    ok: true,
    code: 'ok',
    attempts: attempt,
    durationSec: inputProbe.durationSec,
    size: outputStat.size,
    bitRate: outputProbe.bitRate,
  }
}

async function testVideo(video) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p4m-yt-smoke-'))
  try {
    const first = await fetchAttempt(video, path.join(root, 'attempt-1'), 1)
    if (first.ok || first.stage !== 'download') return first
    fs.rmSync(path.join(root, 'attempt-1'), { recursive: true, force: true })
    return await fetchAttempt(video, path.join(root, 'attempt-2'), 2)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
}

async function main() {
  const rawInputs = parseInputs()
  const videos = rawInputs.map(normalizeInput).filter(Boolean)
  if (videos.length === 0) {
    console.error(
      'Usage: node scripts/youtube-download-smoke.mjs VIDEO_ID_OR_URL [...more]\n' +
        '   or: YOUTUBE_SMOKE_VIDEOS="id1,id2,id3,id4,id5" node scripts/youtube-download-smoke.mjs',
    )
    process.exit(2)
  }

  console.log('== PROD4ME YouTube download smoke test ==')
  const toolsOk = (
    await Promise.all([
      checkTool('yt-dlp', YTDLP_PATH, ['--version']),
      checkTool('ffmpeg', FFMPEG_PATH, ['-version']),
      checkTool('ffprobe', FFPROBE_PATH, ['-version']),
    ])
  ).every(Boolean)
  if (!toolsOk) {
    console.error('Missing required binaries. Install pinned yt-dlp, ffmpeg and ffprobe before running.')
    process.exit(1)
  }
  const provider =
    process.env.BGUTIL_POT_BASE_URL || process.env.BGUTIL_POT_SERVER_HOME
      ? 'configured'
      : 'not configured'
  console.log(`PO token provider: ${provider}`)
  console.log(`Proxy: ${process.env.YTDLP_PROXY ? 'configured' : 'not configured'}`)
  console.log(`Videos: ${videos.length}`)
  console.log('')

  const results = []
  for (let index = 0; index < videos.length; index++) {
    const video = videos[index]
    const result = await testVideo(video)
    results.push({ id: video.id, ...result })
    if (result.ok) {
      console.log(
        `[${index + 1}/${videos.length}] ${video.id} OK duration=${result.durationSec.toFixed(1)}s ` +
          `size=${result.size}B bitrate=${Math.round((result.bitRate || 0) / 1000)}kbps attempt=${result.attempts}`,
      )
    } else {
      console.log(
        `[${index + 1}/${videos.length}] ${video.id} FAILED stage=${result.stage} code=${result.code} ` +
          `attempts=${result.attempts}${result.detail ? ` detail=${result.detail}` : ''}`,
      )
    }
  }

  const okCount = results.filter(result => result.ok).length
  const rate = Math.round((okCount / results.length) * 1000) / 10
  console.log('')
  console.log(`Success rate: ${okCount}/${results.length} (${rate}%)`)
  console.log(JSON.stringify({ okCount, total: results.length, ratePercent: rate, results }, null, 2))
  process.exit(okCount === results.length ? 0 : 1)
}

main().catch(error => {
  console.error('Smoke test crashed:', error instanceof Error ? error.message : String(error))
  process.exit(1)
})
