import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findMany: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }))
vi.mock('@/lib/prisma', () => ({
  prisma: { playlist: { findMany: mocks.findMany } },
}))

import { GET } from './route'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ user: { id: 'producer-1', role: 'PRODUCER' } })
})

describe('GET /api/playlists/options', () => {
  it('returns lightweight options with fullness', async () => {
    mocks.findMany.mockResolvedValue([
      { id: 'p1', title: 'Full', _count: { beats: 25 } },
      { id: 'p2', title: 'Room', _count: { beats: 24 } },
    ])
    const res = await GET()
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      playlists: [
        { id: 'p1', title: 'Full', beatCount: 25, isFull: true },
        { id: 'p2', title: 'Room', beatCount: 24, isFull: false },
      ],
      maxBeats: 25,
    })
  })

  it('requires a producer session', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'artist-1', role: 'ARTIST' } })
    const res = await GET()
    expect(res.status).toBe(403)
    expect(mocks.findMany).not.toHaveBeenCalled()
  })
})
