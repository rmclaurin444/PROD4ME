import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  availability: vi.fn(),
  requireVerifiedUser: vi.fn(),
  getSession: vi.fn(),
  getPage: vi.fn(),
  already: vi.fn(),
}))

vi.mock('@/lib/youtube/availability', () => ({
  getYouTubeImportAvailability: mocks.availability,
}))
vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/youtube/session', () => ({ getYouTubeSession: mocks.getSession }))
vi.mock('@/lib/youtube/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/youtube/api')>('@/lib/youtube/api')
  return { ...actual, getChannelUploadsPage: mocks.getPage }
})
vi.mock('@/lib/youtube/imports', () => ({ alreadyImportedVideoIds: mocks.already }))

import { GET } from './route'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.availability.mockReturnValue({ available: true, reason: null })
  mocks.requireVerifiedUser.mockResolvedValue({
    userId: 'producer-1',
    role: 'PRODUCER',
    email: 'p@example.com',
  })
})

describe('GET /api/youtube/videos', () => {
  it('refuses when the feature switch is off', async () => {
    mocks.availability.mockReturnValue({ available: false, reason: 'disabled' })
    const res = await GET(new Request('http://localhost/api/youtube/videos'))
    expect(res.status).toBe(403)
    expect(mocks.requireVerifiedUser).not.toHaveBeenCalled()
  })

  it('asks the producer to connect when no token cookie exists', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await GET(new Request('http://localhost/api/youtube/videos'))
    expect(res.status).toBe(401)
    expect((await res.json()).code).toBe('YOUTUBE_NOT_CONNECTED')
  })

  it('returns paginated uploads marked as already imported', async () => {
    mocks.getSession.mockResolvedValue({
      userId: 'producer-1',
      accessToken: 'token',
      channelId: 'UC-owned',
      channelTitle: 'My Channel',
      uploadsPlaylistId: 'UU-owned',
      exp: Date.now() + 60_000,
    })
    mocks.getPage.mockResolvedValue({
      videos: [
        {
          videoId: 'aaaaaaaaaaa',
          title: 'One',
          thumbnailUrl: 'https://img/one.jpg',
          durationSec: 30,
          publishedAt: '2026-01-01',
        },
      ],
      nextPageToken: 'PAGE2',
    })
    mocks.already.mockResolvedValue(new Set(['aaaaaaaaaaa']))
    const res = await GET(new Request('http://localhost/api/youtube/videos?pageToken=PAGE1'))
    expect(res.status).toBe(200)
    expect(mocks.getPage).toHaveBeenCalledWith(
      expect.objectContaining({ pageToken: 'PAGE1', channelId: 'UC-owned' }),
    )
    await expect(res.json()).resolves.toEqual({
      channelTitle: 'My Channel',
      nextPageToken: 'PAGE2',
      videos: [
        {
          videoId: 'aaaaaaaaaaa',
          title: 'One',
          thumbnailUrl: 'https://img/one.jpg',
          durationSec: 30,
          publishedAt: '2026-01-01',
          alreadyImported: true,
        },
      ],
    })
  })
})
