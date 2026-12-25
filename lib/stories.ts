import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'
import { prisma } from './prisma.ts'
import { beatInclude, shapeBeat, type BeatWithRelations, type ShapedBeat } from './beats.ts'
import { getAppUrl } from './app-url.ts'
import {
  BUCKET_ARTWORK,
  BUCKET_AUDIO,
  deleteObject,
  getObjectBytes,
  listObjectEntries,
  objectExists,
  putObject,
} from './storage.ts'
import {
  STORY_FPS,
  STORY_HEIGHT,
  STORY_MAX_SECONDS,
  STORY_MIN_SECONDS,
  STORY_MIME,
  STORY_WIDTH,
  storyMaxSeconds,
} from './story-config.ts'

const STORY_PREFIX = 'stories'
const MEDIA_TIMEOUT_MS = 240_000
const inFlight = new Map<string, Promise<Buffer>>()

const PRESET_COLORS: Record<string, [string, string]> = {
  acid: ['D6FF4B', '0F5132'],
  ember: ['FF7F66', '3B0F0D'],
  neon: ['38E8D0', '0B3F6B'],
  violet: ['A78BFA', '2E1065'],
  mono: ['F5F5F5', '111111'],
  sunset: ['FBBF24', '7C2D12'],
}

function resolveFfmpeg(): string {
  const configured = process.env.FFMPEG_PATH?.trim()
  if (configured) return configured
  const local = join(
    process.cwd(),
    '.tools',
    'bin',
    process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  )
  if (existsSync(local)) return local
  return 'ffmpeg'
}

function resolveFont(): string {
  const configured = process.env.STORY_FONT_PATH?.trim()
  if (configured && existsSync(configured)) return configured
  return join(process.cwd(), 'assets', 'fonts', 'Geist-Regular.ttf')
}

function runFfmpeg(args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(resolveFfmpeg(), args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stderr: Buffer[] = []
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, MEDIA_TIMEOUT_MS)
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.on('error', err => {
      clearTimeout(timer)
      reject(new Error(`ffmpeg could not start: ${err.message}`))
    })
    child.on('close', code => {
      clearTimeout(timer)
      if (timedOut) {
        reject(new Error('ffmpeg timed out'))
        return
      }
      if (code !== 0) {
        const text = Buffer.concat(stderr).toString('utf8').trim()
        reject(new Error(`ffmpeg exited with code ${code}: ${text.slice(0, 600)}`))
        return
      }
      resolve()
    })
  })
}

export function storyContentHash(beat: BeatWithRelations, shaped: ShapedBeat): string {
  const payload = JSON.stringify({
    title: shaped.title,
    producer: shaped.producer,
    bpm: shaped.bpm,
    musicalKey: shaped.musicalKey,
    tags: shaped.tags.slice(0, 2),
    artUrl: shaped.artUrl,
    artPreset: shaped.artPreset,
    audioKey: beat.audioKey,
    durationSec: beat.durationSec,
  })
  return createHash('sha256').update(payload).digest('hex').slice(0, 16)
}

export function storyObjectKey(beatId: string, hash: string, durationSec: number): string {
  return `${STORY_PREFIX}/${beatId}/${hash}-${durationSec}s.mp4`
}

/** Delete every cached Story MP4 for a beat (called on edit/delete). */
export async function clearBeatStoryClips(beatId: string): Promise<void> {
  try {
    const entries = await listObjectEntries(BUCKET_AUDIO, `${STORY_PREFIX}/${beatId}/`)
    await Promise.all(
      entries.map(entry =>
        deleteObject({ bucket: BUCKET_AUDIO, key: entry.key }).catch(err =>
          console.warn('Story cache delete failed:', entry.key, err)
        )
      )
    )
  } catch (error) {
    console.warn('Could not clear Story clips for beat', beatId, error)
  }
}

/** Clear inherited-art Story clips after playlist cover changes/deletion. */
export async function clearPlaylistStoryClips(
  playlistId: string,
  onlyInherited = true
): Promise<void> {
  try {
    const beats = await prisma.beat.findMany({
      where: {
        playlistId,
        ...(onlyInherited ? { artKey: null, artUrl: null, artPreset: null } : {}),
      },
      select: { id: true },
    })
    await Promise.all(beats.map(beat => clearBeatStoryClips(beat.id)))
  } catch (error) {
    console.warn('Could not clear playlist Story clips', playlistId, error)
  }
}

function wrapText(value: string, maxChars: number, maxLines: number): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Untitled beat'
  const words = clean.split(' ')
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxChars) {
      current = candidate
      continue
    }
    if (current) lines.push(current)
    if (word.length > maxChars) {
      lines.push(`${word.slice(0, maxChars - 1)}…`)
      current = ''
    } else {
      current = word
    }
    if (lines.length >= maxLines) break
  }
  if (current && lines.length < maxLines) lines.push(current)
  if (lines.length > maxLines) lines.length = maxLines
  if (lines.length === maxLines) {
    // Signal truncation if content remains after the selected lines.
    const consumed = lines.join(' ').length
    if (consumed < clean.length - 1) {
      const last = lines[maxLines - 1]
      lines[maxLines - 1] = `${last.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`
    }
  }
  return lines.join('\n')
}

async function fetchArtworkBytes(beat: BeatWithRelations): Promise<Buffer | null> {
  try {
    if (beat.artKey) return await getObjectBytes(BUCKET_ARTWORK, beat.artKey)
    if (beat.artUrl) {
      const res = await fetch(new URL(beat.artUrl, getAppUrl()), {
        signal: AbortSignal.timeout(10_000),
      })
      if (res.ok) return Buffer.from(await res.arrayBuffer())
    }
    if (!beat.artPreset && beat.playlist?.artKey) {
      return await getObjectBytes(BUCKET_ARTWORK, beat.playlist.artKey)
    }
  } catch (error) {
    console.warn('Story artwork fetch failed, using preset cover:', error)
  }
  return null
}

async function prepareBackground(
  dir: string,
  beat: BeatWithRelations,
  shaped: ShapedBeat
): Promise<string> {
  const bgPath = join(dir, 'bg.png')
  const artBytes = await fetchArtworkBytes(beat)
  if (artBytes) {
    const artPath = join(dir, 'artwork.bin')
    await writeFile(artPath, artBytes)
    try {
      await runFfmpeg(
        [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          'artwork.bin',
          '-frames:v',
          '1',
          '-vf',
          `scale=${STORY_WIDTH}:${STORY_HEIGHT}:force_original_aspect_ratio=increase,crop=${STORY_WIDTH}:${STORY_HEIGHT}`,
          'bg.png',
        ],
        dir
      )
      if (existsSync(bgPath)) return 'bg.png'
    } catch (error) {
      console.warn('Story artwork decode failed, using preset background:', error)
    }
  }

  const preset = shaped.artPreset && PRESET_COLORS[shaped.artPreset] ? shaped.artPreset : 'acid'
  const [c0, c1] = PRESET_COLORS[preset] ?? PRESET_COLORS.acid
  await runFfmpeg(
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      `gradients=s=${STORY_WIDTH}x${STORY_HEIGHT}:c0=0x${c0}:c1=0x${c1}:x0=0:y0=0:x1=${STORY_WIDTH}:y1=${STORY_HEIGHT}`,
      '-frames:v',
      '1',
      'bg.png',
    ],
    dir
  )
  return 'bg.png'
}

function buildMeta(shaped: ShapedBeat): string {
  const parts: string[] = []
  if (shaped.bpm) parts.push(`${shaped.bpm} BPM`)
  if (shaped.musicalKey) parts.push(shaped.musicalKey)
  for (const tag of shaped.tags.slice(0, 2)) {
    const clean = tag.replace(/\s+/g, '')
    if (clean) parts.push(`#${clean}`)
  }
  return parts.join('  ·  ').slice(0, 46)
}

async function renderStoryClip(
  beat: BeatWithRelations,
  shaped: ShapedBeat,
  durationSec: number
): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'prod4me-story-'))
  try {
    const fontPath = resolveFont()
    if (!existsSync(fontPath)) throw new Error('Story font is missing')
    await copyFile(fontPath, join(dir, 'font.ttf'))

    const audio = await getObjectBytes(BUCKET_AUDIO, beat.audioKey)
    const audioExt = extname(beat.audioKey) || '.bin'
    const audioName = `audio${audioExt.replace(/[^a-zA-Z0-9.]/g, '') || '.bin'}`
    await writeFile(join(dir, audioName), audio)

    const bg = await prepareBackground(dir, beat, shaped)
    const title = wrapText(shaped.title, 18, 2)
    const producer = `@${shaped.producer}`.slice(0, 28)
    const meta = buildMeta(shaped)
    await writeFile(join(dir, 'title.txt'), title, 'utf8')
    await writeFile(join(dir, 'producer.txt'), producer, 'utf8')
    await writeFile(join(dir, 'meta.txt'), meta, 'utf8')

    const W = STORY_WIDTH
    const H = STORY_HEIGHT
    const filter = [
      `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},` +
        `drawbox=x=0:y=0:w=iw:h=ih:color=black@0.12:t=fill,` +
        `drawbox=x=0:y=0:w=iw:h=240:color=black@0.34:t=fill,` +
        `drawbox=x=0:y=930:w=iw:h=990:color=black@0.28:t=fill,` +
        `drawbox=x=0:y=1120:w=iw:h=800:color=black@0.28:t=fill,` +
        `drawbox=x=0:y=1320:w=iw:h=600:color=black@0.30:t=fill[bg]`,
      `[1:a]atrim=0:${durationSec},asetpts=PTS-STARTPTS,asplit=2[aud][wave]`,
      `[wave]showwaves=s=920x160:mode=cline:rate=${STORY_FPS}:colors=0xD6FF4B|0xFFFFFF[waves]`,
      `[bg][waves]overlay=x=80:y=1380:shortest=1[base]`,
      `[base]` +
        `drawbox=x=80:y=1800:w=920:h=6:color=white@0.25:t=fill,` +
        `drawtext=fontfile=font.ttf:text='PROD4ME':fontcolor=white:fontsize=42:x=80:y=100:shadowcolor=black@0.75:shadowx=0:shadowy=3,` +
        `drawtext=fontfile=font.ttf:text='BEAT STORY':fontcolor=white@0.78:fontsize=28:x=790:y=112:shadowcolor=black@0.7:shadowx=0:shadowy=2,` +
        `drawtext=fontfile=font.ttf:textfile=producer.txt:expansion=none:fontcolor=0xD6FF4B:fontsize=46:x=80:y=1000:shadowcolor=black@0.8:shadowx=0:shadowy=3,` +
        `drawtext=fontfile=font.ttf:textfile=title.txt:expansion=none:fontcolor=white:fontsize=78:line_spacing=8:x=80:y=1070:shadowcolor=black@0.85:shadowx=0:shadowy=4,` +
        `drawtext=fontfile=font.ttf:textfile=meta.txt:expansion=none:fontcolor=white@0.9:fontsize=34:x=80:y=1310:shadowcolor=black@0.8:shadowx=0:shadowy=3,` +
        `drawtext=fontfile=font.ttf:text='Tap the link sticker to listen':expansion=none:fontcolor=white:fontsize=36:x=80:y=1655:shadowcolor=black@0.8:shadowx=0:shadowy=3,` +
        `drawtext=fontfile=font.ttf:text='LISTEN ON PROD4ME':expansion=none:fontcolor=white@0.65:fontsize=27:x=80:y=1735:shadowcolor=black@0.7:shadowx=0:shadowy=2[v]`,
    ].join(';')

    await runFfmpeg(
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-loop',
        '1',
        '-framerate',
        String(STORY_FPS),
        '-i',
        bg,
        '-i',
        audioName,
        '-filter_complex',
        filter,
        '-map',
        '[v]',
        '-map',
        '[aud]',
        '-t',
        String(durationSec),
        '-shortest',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-r',
        String(STORY_FPS),
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        'out.mp4',
      ],
      dir
    )
    return await readFile(join(dir, 'out.mp4'))
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * Return a cached (or freshly rendered) Story MP4 for a public beat. The clip
 * contains `durationSec` seconds or less of the beat audio (never loops), and
 * is cached in the private bucket keyed by a content hash.
 */
export async function getOrCreateBeatStoryClip(
  beat: BeatWithRelations,
  shaped: ShapedBeat,
  requestedDurationSec: number
): Promise<{ buffer: Buffer; durationSec: number; cached: boolean }> {
  const max = storyMaxSeconds(beat.durationSec)
  const durationSec = Math.max(
    STORY_MIN_SECONDS,
    Math.min(max, Math.min(STORY_MAX_SECONDS, Math.floor(requestedDurationSec)))
  )
  const hash = storyContentHash(beat, shaped)
  const key = storyObjectKey(beat.id, hash, durationSec)
  const cacheHit = await objectExists(BUCKET_AUDIO, key).catch(() => false)
  if (cacheHit) {
    const buffer = await getObjectBytes(BUCKET_AUDIO, key)
    return { buffer, durationSec, cached: true }
  }

  const existing = inFlight.get(key)
  if (existing) {
    return { buffer: await existing, durationSec, cached: false }
  }
  const job = (async () => {
    const buffer = await renderStoryClip(beat, shaped, durationSec)
    await putObject(BUCKET_AUDIO, key, buffer, STORY_MIME).catch(error =>
      console.warn('Story cache upload failed:', error)
    )
    return buffer
  })()
  inFlight.set(key, job)
  try {
    return { buffer: await job, durationSec, cached: false }
  } finally {
    inFlight.delete(key)
  }
}

export async function getPublicStoryBeat(id: string): Promise<{
  beat: BeatWithRelations
  shaped: ShapedBeat
} | null> {
  const beat = await prisma.beat.findUnique({ where: { id }, include: beatInclude })
  if (!beat || beat.visibility !== 'PUBLIC') return null
  return { beat, shaped: await shapeBeat(beat) }
}
