import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computePeaksFromFloat32Buffer } from '../audio-peaks'
import {
  buildFfmpegMp3Args,
  buildYtDlpArgs,
  downloadLargestThumbnail,
  downloadYouTubeAudio,
  runCommand,
  type ProcessRunner,
} from './download'

const savedEnv: Record<string, string | undefined> = {}
function setEnv(key: string, value: string | undefined) {
  if (!(key in savedEnv)) savedEnv[key] = process.env[key]
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  for (const key of Object.keys(savedEnv)) delete savedEnv[key]
  vi.restoreAllMocks()
})

describe('worker command arguments', () => {
  it('builds yt-dlp/ffmpeg args as an array with provider, proxy and JS runtime config', () => {
    setEnv('BGUTIL_POT_BASE_URL', 'http://provider.internal:4416')
    setEnv('YTDLP_PROXY', 'http://proxy.internal:8080')
    setEnv('YTDLP_PLUGIN_DIRS', '/opt/plugins')
    const args = buildYtDlpArgs({ videoId: 'aaaaaaaaaaa', outputTemplate: '/tmp/out/source.%(ext)s' })
    expect(args).toContain('--no-playlist')
    expect(args).toContain('--no-cookies-from-browser')
    expect(args).toContain('youtubepot-bgutilhttp:base_url=http://provider.internal:4416')
    expect(args).toContain('--proxy')
    expect(args).toContain('http://proxy.internal:8080')
    expect(args).toContain('--plugin-dirs')
    expect(args).toContain('/opt/plugins')
    expect(args).toContain('--js-runtimes')
    expect(args).toContain(`node:${process.execPath}`)
    expect(args[args.length - 1]).toBe('https://www.youtube.com/watch?v=aaaaaaaaaaa')
    const ffmpegArgs = buildFfmpegMp3Args('/tmp/in', '/tmp/out.mp3')
    expect(Array.isArray(ffmpegArgs)).toBe(true)
    expect(ffmpegArgs).toEqual(expect.arrayContaining(['-codec:a', 'libmp3lame', '-b:a', '320k']))
  })

  it('enforces a process timeout without a shell', async () => {
    const started = Date.now()
    const result = await runCommand(
      process.execPath,
      ['-e', 'setTimeout(() => {}, 5000)'],
      { timeoutMs: 250 },
    )
    expect(result.timedOut).toBe(true)
    expect(Date.now() - started).toBeLessThan(3000)
  })
})

describe('download retry and peaks', () => {
  it('retries a failed download once and removes failed attempt files', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p4m-download-test-'))
    let calls = 0
    const runner: ProcessRunner = vi.fn(async (_command, args) => {
      calls++
      if (calls === 1) {
        return { code: 1, signal: null, timedOut: false, stdout: Buffer.alloc(0), stderr: 'blocked' }
      }
      const templateIndex = args.indexOf('-o')
      const filePath = args[templateIndex + 1].replace('%(ext)s', 'webm')
      fs.writeFileSync(filePath, 'audio-bytes')
      return {
        code: 0,
        signal: null,
        timedOut: false,
        stdout: Buffer.from(`${filePath}\n`),
        stderr: '',
      }
    })
    try {
      const result = await downloadYouTubeAudio({
        videoId: 'aaaaaaaaaaa',
        tempDir,
        runner: runner as ProcessRunner,
      })
      expect(result).toMatchObject({ ok: true, attempt: 2, bytes: 11 })
      expect(calls).toBe(2)
      expect(fs.existsSync(path.join(tempDir, 'attempt-1'))).toBe(false)
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('returns failure after both attempts and cleans attempt dirs', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'p4m-download-fail-'))
    const runner: ProcessRunner = vi.fn(async () => ({
      code: 1,
      signal: null,
      timedOut: false,
      stdout: Buffer.alloc(0),
      stderr: 'still blocked',
    }))
    try {
      const result = await downloadYouTubeAudio({
        videoId: 'aaaaaaaaaaa',
        tempDir,
        runner: runner as ProcessRunner,
      })
      expect(result).toMatchObject({ ok: false, code: 'download_failed', attempt: 2 })
      expect(runner).toHaveBeenCalledTimes(2)
      expect(fs.readdirSync(tempDir)).toEqual([])
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })

  it('computes 128 normalized peaks like upload-client', () => {
    const samples = new Float32Array(1280)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i / 10) * 0.5
    samples[640] = 1
    const buffer = Buffer.from(samples.buffer)
    const peaks = computePeaksFromFloat32Buffer(buffer)
    expect(peaks).not.toBeNull()
    expect(peaks).toHaveLength(128)
    expect(Math.max(...peaks!)).toBe(1)
    expect(peaks!.every(value => value >= 0 && value <= 1)).toBe(true)
    expect(peaks![10]).toBe(Math.round(peaks![10] * 1000) / 1000)
  })

  it('validates thumbnail type and size and falls through candidates', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('maxresdefault')) {
        return new Response(Buffer.from('not-an-image-type'), {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      }
      return new Response(Buffer.from('jpeg-bytes'), {
        status: 200,
        headers: { 'content-type': 'image/jpeg' },
      })
    }) as unknown as typeof fetch
    const image = await downloadLargestThumbnail({
      videoId: 'aaaaaaaaaaa',
      storedUrl: null,
      fetchImpl,
    })
    expect(image).toMatchObject({ contentType: 'image/jpeg', extension: 'jpg' })
  })
})
