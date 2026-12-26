import { describe, expect, it } from 'vitest'
import {
  MAX_YOUTUBE_BATCH,
  batchLimitWithExistingRows,
  dailyLimitError,
  startOfUtcDay,
  validateImportBatch,
} from './limits'
import {
  buildBeatPayload,
  importToBulkRowFields,
  routeImportSelection,
} from './import-form'
import type { YouTubeImportView } from './types'

const ID1 = 'aaaaaaaaaaa'
const ID2 = 'bbbbbbbbbbb'

describe('YouTube batch and daily limits', () => {
  it('accepts only bare video IDs, no URLs or duplicates', () => {
    expect(validateImportBatch([ID1, ID2])).toEqual({ ok: true, videoIds: [ID1, ID2] })
    expect(validateImportBatch(['https://youtube.com/watch?v=aaaaaaaaaaa'])).toMatchObject({ ok: false })
    expect(validateImportBatch([ID1, ID1])).toMatchObject({ ok: false })
    expect(validateImportBatch([])).toMatchObject({ ok: false })
    expect(validateImportBatch('not-array')).toMatchObject({ ok: false })
  })

  it('caps a batch at 25 including existing bulk rows', () => {
    const ids = Array.from({ length: MAX_YOUTUBE_BATCH + 1 }, (_, i) =>
      `vid${String(i).padStart(8, '0')}`,
    )
    expect(validateImportBatch(ids.slice(0, MAX_YOUTUBE_BATCH))).toMatchObject({ ok: true })
    expect(validateImportBatch(ids)).toMatchObject({ ok: false })
    expect(batchLimitWithExistingRows(20, 5)).toBeNull()
    expect(batchLimitWithExistingRows(20, 6)).toMatch(/Only 5 slots left/)
    expect(batchLimitWithExistingRows(25, 1)).toMatch(/Only 0 slots left/)
  })

  it('enforces 50 imports per UTC day on the server', () => {
    expect(dailyLimitError(49, 1)).toBeNull()
    expect(dailyLimitError(50, 1)).toMatch(/Daily import limit/)
    expect(dailyLimitError(0, 51)).toMatch(/Daily import limit/)
    const day = startOfUtcDay(new Date('2026-12-26T23:59:59Z'))
    expect(day.toISOString()).toBe('2026-12-26T00:00:00.000Z')
  })
})

describe('import routing and playlist assignment', () => {
  const record: YouTubeImportView = {
    id: 'import-1',
    youtubeVideoId: ID1,
    title: 'Exact YouTube Title',
    status: 'READY',
    errorCode: null,
    errorMessage: null,
    audioKey: 'audio/user/one.mp3',
    artKey: 'artwork/user/one.jpg',
    artUrl: 'https://media.test/artwork/user/one.jpg',
    thumbnailUrl: 'https://i.ytimg.com/vi/aaaaaaaaaaa/maxresdefault.jpg',
    peaks: [0.5, 1],
    durationSec: 123,
    rightsConfirmedAt: '2026-12-26T00:00:00.000Z',
    expiresAt: '2026-12-27T00:00:00.000Z',
    beatId: null,
    createdAt: '2026-12-26T00:00:00.000Z',
  }

  it('routes one video to single and two or more to bulk', () => {
    expect(routeImportSelection(1)).toBe('single')
    expect(routeImportSelection(2)).toBe('bulk')
    expect(routeImportSelection(25)).toBe('bulk')
  })

  it('imported rows start with no playlist and their own thumbnail as artwork', () => {
    const fields = importToBulkRowFields(record)
    expect(fields.playlistRef).toBeNull()
    expect(fields.audioKey).toBe(record.audioKey)
    expect(fields.artKey).toBe(record.artKey)
    expect(fields.artworkPreview).toBe(record.artUrl)
    expect(fields.artworkPreset).toBeNull()
    expect(fields.title).toBe('Exact YouTube Title')
  })

  it('sends playlistId and importId when an imported row is assigned to a playlist', () => {
    const fields = importToBulkRowFields(record)
    const baseInput = {
      title: 'Exact YouTube Title',
      bpm: '120',
      musicalKey: 'C minor',
      price: 35,
      exclusivePrice: '',
      tags: ['trap'],
      audioKey: 'audio/user/one.mp3',
      artKey: 'artwork/user/one.jpg',
      artPreset: null,
      peaks: [0.5, 1],
      durationSec: 123,
    }
    const payload = buildBeatPayload({
      ...baseInput,
      playlistId: 'playlist-1',
      importId: 'import-1',
    })
    expect(payload).toMatchObject({
      title: 'Exact YouTube Title',
      audioKey: 'audio/user/one.mp3',
      artKey: 'artwork/user/one.jpg',
      artPreset: null,
      playlistId: 'playlist-1',
      importId: 'import-1',
    })
    const noPlaylist = buildBeatPayload({
      ...baseInput,
      playlistId: null,
      importId: null,
    })
    expect('playlistId' in noPlaylist).toBe(false)
    expect('importId' in noPlaylist).toBe(false)
  })
})
