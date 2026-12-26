import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./prisma.ts', () => ({ prisma: {} }))
vi.mock('./storage.ts', () => ({
  publicUrl: (bucket: string, key: string) => `${bucket}/${key}`,
  BUCKET_ARTWORK: 'artwork',
}))
vi.mock('./payouts.ts', () => ({ acceptsPayments: () => true }))

import {
  PlaylistFullError,
  PlaylistNotFoundError,
  appendBeatsToPlaylist,
  reservePlaylistSlotForNewBeat,
} from './playlists'
import { MAX_BEATS_PER_PLAYLIST } from './playlist-limits'

function fakeTx(overrides: {
  ownerId?: string
  count?: number
  maxPosition?: number | null
  existingIds?: string[]
} = {}) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    playlist: {
      findUnique: vi.fn().mockResolvedValue({
        producerId: overrides.ownerId ?? 'producer-1',
      }),
    },
    beat: {
      count: vi.fn().mockResolvedValue(overrides.count ?? 0),
      aggregate: vi.fn().mockResolvedValue({
        _max: { playlistPosition: overrides.maxPosition ?? null },
      }),
      findMany: vi.fn().mockResolvedValue((overrides.existingIds ?? []).map(id => ({ id }))),
      update: vi.fn().mockResolvedValue({}),
    },
  }
}

beforeEach(() => vi.clearAllMocks())

describe('reservePlaylistSlotForNewBeat', () => {
  it('locks the playlist and returns the position after the tail', async () => {
    const tx = fakeTx({ count: 24, maxPosition: 5 })
    await expect(
      reservePlaylistSlotForNewBeat(tx as never, 'playlist-1', 'producer-1'),
    ).resolves.toBe(6)
    expect(tx.$queryRaw).toHaveBeenCalled()
  })

  it('starts at 0 for an empty playlist', async () => {
    const tx = fakeTx({ count: 0, maxPosition: null })
    await expect(
      reservePlaylistSlotForNewBeat(tx as never, 'playlist-1', 'producer-1'),
    ).resolves.toBe(0)
  })

  it('rejects a full playlist', async () => {
    const tx = fakeTx({ count: MAX_BEATS_PER_PLAYLIST })
    await expect(
      reservePlaylistSlotForNewBeat(tx as never, 'playlist-1', 'producer-1'),
    ).rejects.toBeInstanceOf(PlaylistFullError)
  })

  it('rejects a playlist owned by another producer', async () => {
    const tx = fakeTx({ ownerId: 'producer-2' })
    await expect(
      reservePlaylistSlotForNewBeat(tx as never, 'playlist-1', 'producer-1'),
    ).rejects.toBeInstanceOf(PlaylistNotFoundError)
  })
})

describe('appendBeatsToPlaylist', () => {
  it('appends only new beats at the tail', async () => {
    const tx = fakeTx({ count: 2, maxPosition: 10, existingIds: ['b1'] })
    await expect(
      appendBeatsToPlaylist(tx as never, 'playlist-1', 'producer-1', ['b1', 'b2', 'b3']),
    ).resolves.toBe(2)
    expect(tx.beat.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'b2' },
      data: { playlistId: 'playlist-1', playlistPosition: 11 },
    })
    expect(tx.beat.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'b3' },
      data: { playlistId: 'playlist-1', playlistPosition: 12 },
    })
  })

  it('rejects additions that would exceed the cap', async () => {
    const tx = fakeTx({ count: 24 })
    await expect(
      appendBeatsToPlaylist(tx as never, 'playlist-1', 'producer-1', ['b1', 'b2']),
    ).rejects.toBeInstanceOf(PlaylistFullError)
    expect(tx.beat.update).not.toHaveBeenCalled()
  })

  it('does nothing when every beat is already in the playlist', async () => {
    const tx = fakeTx({ count: 25, existingIds: ['b1'] })
    await expect(
      appendBeatsToPlaylist(tx as never, 'playlist-1', 'producer-1', ['b1']),
    ).resolves.toBe(0)
    expect(tx.beat.update).not.toHaveBeenCalled()
  })
})
