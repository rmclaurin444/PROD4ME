import fs from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  objectExists: vi.fn(),
  putObject: vi.fn(),
  deleteObject: vi.fn(),
  headObject: vi.fn(),
  getObjectBuffer: vi.fn(),
  buildKey: vi.fn((prefix: string, userId: string, ext: string) => `${prefix}/${userId}/new.${ext}`),
  keyBelongsTo: vi.fn((key: string, prefix: string, userId: string) =>
    key.startsWith(`${prefix}/${userId}/`),
  ),
  downloadLargestThumbnail: vi.fn(),
  downloadYouTubeAudio: vi.fn(),
  probeDurationSec: vi.fn(),
  transcodeToMp3: vi.fn(),
  computePeaksForFile: vi.fn(),
}))

vi.mock('../prisma.ts', () => ({
  prisma: {
    youTubeImport: {
      findUnique: mocks.findUnique,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
  },
}))
vi.mock('../storage.ts', () => ({
  BUCKET_AUDIO: 'audio-bucket',
  BUCKET_ARTWORK: 'art-bucket',
  buildKey: mocks.buildKey,
  deleteObject: mocks.deleteObject,
  getObjectBuffer: mocks.getObjectBuffer,
  headObject: mocks.headObject,
  keyBelongsTo: mocks.keyBelongsTo,
  objectExists: mocks.objectExists,
  putObject: mocks.putObject,
}))
vi.mock('./download.ts', () => ({
  MAX_AUDIO_BYTES: 100 * 1024 * 1024,
  downloadLargestThumbnail: mocks.downloadLargestThumbnail,
  downloadYouTubeAudio: mocks.downloadYouTubeAudio,
  probeDurationSec: mocks.probeDurationSec,
  transcodeToMp3: mocks.transcodeToMp3,
  computePeaksForFile: mocks.computePeaksForFile,
}))

import { processYouTubeImport } from './processor'

type Row = Record<string, unknown>

function baseRow(overrides: Row = {}): Row {
  return {
    id: 'imp-1',
    producerId: 'user-1',
    youtubeVideoId: 'aaaaaaaaaaa',
    channelId: 'UC-owned',
    title: 'Exact YouTube Title',
    thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/maxresdefault.jpg',
    status: 'QUEUED',
    errorCode: null,
    errorMessage: null,
    audioKey: null,
    artKey: null,
    sourceKey: null,
    peaks: null,
    durationSec: null,
    rightsConfirmedAt: new Date(),
    expiresAt: new Date(Date.now() + 86_400_000),
    beatId: null,
    ...overrides,
  }
}

function wireRow(initial: Row) {
  let row = initial
  mocks.findUnique.mockImplementation(async () => row)
  mocks.updateMany.mockImplementation(async () => {
    row = { ...row, status: 'PROCESSING' }
    return { count: 1 }
  })
  mocks.update.mockImplementation(async ({ data }: { data: Row }) => {
    row = { ...row, ...data }
    return row
  })
  return () => row
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.YOUTUBE_IMPORT_ENABLED = '1'
  mocks.objectExists.mockResolvedValue(false)
  mocks.putObject.mockResolvedValue({})
  mocks.deleteObject.mockResolvedValue({})
  mocks.downloadLargestThumbnail.mockResolvedValue({
    buffer: Buffer.from('jpeg'),
    contentType: 'image/jpeg',
    extension: 'jpg',
  })
  mocks.computePeaksForFile.mockResolvedValue(Array(128).fill(0.5))
  mocks.probeDurationSec.mockResolvedValue(120)
})

describe('processYouTubeImport', () => {
  it('does nothing when the server-side switch is off', async () => {
    process.env.YOUTUBE_IMPORT_ENABLED = '0'
    await processYouTubeImport('imp-1')
    expect(mocks.findUnique).not.toHaveBeenCalled()
    process.env.YOUTUBE_IMPORT_ENABLED = '1'
  })

  it('keeps title and artwork when the download still fails after retry', async () => {
    const getRow = wireRow(baseRow())
    const created: string[] = []
    const originalMkdtemp = fs.promises.mkdtemp
    vi.spyOn(fs.promises, 'mkdtemp').mockImplementation(async prefix => {
      const dir = await originalMkdtemp(prefix)
      created.push(dir)
      return dir
    })
    mocks.downloadYouTubeAudio.mockResolvedValue({
      ok: false,
      code: 'download_failed',
      attempt: 2,
      message: 'blocked',
    })
    try {
      await processYouTubeImport('imp-1')
      const row = getRow()
      expect(row.status).toBe('FALLBACK_REQUIRED')
      expect(row.errorCode).toBe('download_failed')
      expect(row.title).toBe('Exact YouTube Title')
      expect(row.artKey).toBe('artwork/user-1/new.jpg')
      expect(row.audioKey).toBeNull()
      expect(mocks.putObject).toHaveBeenCalledWith(
        'art-bucket',
        'artwork/user-1/new.jpg',
        Buffer.from('jpeg'),
        'image/jpeg',
      )
      expect(created).toHaveLength(1)
      expect(fs.existsSync(created[0])).toBe(false)
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('is idempotent once READY: retry creates no new files', async () => {
    wireRow(
      baseRow({
        status: 'READY',
        audioKey: 'audio/user-1/ready.mp3',
        artKey: 'artwork/user-1/ready.jpg',
        peaks: Array(128).fill(0.5),
        durationSec: 120,
      }),
    )
    mocks.objectExists.mockResolvedValue(true)
    await processYouTubeImport('imp-1')
    expect(mocks.downloadYouTubeAudio).not.toHaveBeenCalled()
    expect(mocks.putObject).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('extracts MP3 from a dropped MP4 fallback and deletes the temp source', async () => {
    const getRow = wireRow(
      baseRow({
        status: 'QUEUED',
        sourceKey: 'imports/user-1/source.mp4',
        artKey: 'artwork/user-1/art.jpg',
      }),
    )
    mocks.objectExists.mockImplementation(async (_bucket: string, key: string) =>
      key === 'artwork/user-1/art.jpg',
    )
    mocks.headObject.mockResolvedValue({ size: 1000, contentType: 'video/mp4' })
    mocks.getObjectBuffer.mockResolvedValue(Buffer.from('video'))
    mocks.transcodeToMp3.mockImplementation(async ({ outputPath }: { outputPath: string }) => {
      fs.writeFileSync(outputPath, 'mp3-bytes')
      return { ok: true }
    })
    await processYouTubeImport('imp-1')
    const row = getRow()
    expect(mocks.downloadYouTubeAudio).not.toHaveBeenCalled()
    expect(mocks.transcodeToMp3).toHaveBeenCalled()
    expect(row.status).toBe('READY')
    expect(row.audioKey).toBe('audio/user-1/new.mp3')
    expect(row.sourceKey).toBeNull()
    expect(row.artKey).toBe('artwork/user-1/art.jpg')
    expect(mocks.putObject).toHaveBeenCalledWith(
      'audio-bucket',
      'audio/user-1/new.mp3',
      Buffer.from('mp3-bytes'),
      'audio/mpeg',
    )
    expect(mocks.deleteObject).toHaveBeenCalledWith({
      bucket: 'audio-bucket',
      key: 'imports/user-1/source.mp4',
    })
  })
})
