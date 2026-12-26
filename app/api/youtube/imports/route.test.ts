import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  availability: vi.fn(),
  requireVerifiedUser: vi.fn(),
  getSession: vi.fn(),
  verifyImportVideos: vi.fn(),
  createRows: vi.fn(),
  listImports: vi.fn(),
  shapeImport: vi.fn((row: Record<string, unknown>) => row),
  enqueue: vi.fn(),
  count: vi.fn(),
}))

vi.mock('@/lib/youtube/availability', () => ({
  getYouTubeImportAvailability: mocks.availability,
}))
vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/youtube/session', () => ({ getYouTubeSession: mocks.getSession }))
vi.mock('@/lib/youtube/api', () => ({ verifyImportVideos: mocks.verifyImportVideos }))
vi.mock('@/lib/youtube/imports', () => ({
  createYouTubeImportRows: mocks.createRows,
  listProducerYouTubeImports: mocks.listImports,
  shapeYouTubeImport: mocks.shapeImport,
}))
vi.mock('@/lib/jobs/queue', () => ({ enqueueYouTubeImport: mocks.enqueue }))
vi.mock('@/lib/prisma', () => ({
  prisma: { youTubeImport: { count: mocks.count } },
}))

import { GET, POST } from './route'

const ID1 = 'aaaaaaaaaaa'
const ID2 = 'bbbbbbbbbbb'
const token = {
  userId: 'producer-1',
  accessToken: 'secret-access-token',
  channelId: 'UC-owned',
  channelTitle: 'Channel',
  uploadsPlaylistId: 'UU-owned',
  exp: Date.now() + 60_000,
}

function post(body: unknown) {
  return POST(
    new Request('http://localhost/api/youtube/imports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.availability.mockReturnValue({ available: true, reason: null })
  mocks.requireVerifiedUser.mockResolvedValue({
    userId: 'producer-1',
    role: 'PRODUCER',
    email: 'p@example.com',
  })
  mocks.getSession.mockResolvedValue(token)
  mocks.count.mockResolvedValue(0)
  mocks.enqueue.mockResolvedValue(undefined)
})

describe('/api/youtube/imports', () => {
  it('refuses requests and skips auth when the off switch is off', async () => {
    mocks.availability.mockReturnValue({ available: false, reason: 'disabled' })
    expect((await GET(new Request('http://localhost/api/youtube/imports?pending=1'))).status).toBe(403)
    expect((await post({ videoIds: [ID1], rightsConfirmed: true })).status).toBe(403)
    expect(mocks.requireVerifiedUser).not.toHaveBeenCalled()
  })

  it('requires a producer and rights confirmation', async () => {
    mocks.requireVerifiedUser.mockResolvedValue({
      userId: 'artist-1',
      role: 'ARTIST',
      email: 'a@example.com',
    })
    expect((await post({ videoIds: [ID1], rightsConfirmed: true })).status).toBe(403)

    mocks.requireVerifiedUser.mockResolvedValue({
      userId: 'producer-1',
      role: 'PRODUCER',
      email: 'p@example.com',
    })
    const res = await post({ videoIds: [ID1], rightsConfirmed: false })
    expect(res.status).toBe(400)
    expect((await res.json()).code).toBe('RIGHTS_CONFIRMATION_REQUIRED')
    expect(mocks.verifyImportVideos).not.toHaveBeenCalled()
  })

  it('accepts only video IDs, never URLs', async () => {
    const res = await post({
      videoIds: ['https://www.youtube.com/watch?v=aaaaaaaaaaa'],
      rightsConfirmed: true,
    })
    expect(res.status).toBe(400)
    expect(mocks.verifyImportVideos).not.toHaveBeenCalled()
  })

  it('requires a connected YouTube session', async () => {
    mocks.getSession.mockResolvedValue(null)
    const res = await post({ videoIds: [ID1], rightsConfirmed: true })
    expect(res.status).toBe(401)
    expect((await res.json()).code).toBe('YOUTUBE_NOT_CONNECTED')
  })

  it('enforces 50 imports per day on the server', async () => {
    mocks.count.mockResolvedValue(49)
    const res = await post({ videoIds: [ID1, ID2], rightsConfirmed: true })
    expect(res.status).toBe(429)
    expect((await res.json()).code).toBe('YOUTUBE_DAILY_LIMIT')
    expect(mocks.verifyImportVideos).not.toHaveBeenCalled()
    expect(mocks.createRows).not.toHaveBeenCalled()
  })

  it('refuses videos that fail ownership or eligibility', async () => {
    mocks.verifyImportVideos.mockResolvedValue([
      {
        video: { videoId: ID1, title: 'Not mine' },
        error: 'not_owned',
        errorMessage: 'This video is not from your connected YouTube channel',
      },
    ])
    const res = await post({ videoIds: [ID1], rightsConfirmed: true })
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.code).toBe('YOUTUBE_VIDEO_INELIGIBLE')
    expect(data.details[0]).toMatchObject({ videoId: ID1, reason: 'not_owned' })
    expect(mocks.createRows).not.toHaveBeenCalled()
  })

  it('creates one record per video, enqueues importId-only jobs and returns imports', async () => {
    mocks.verifyImportVideos.mockResolvedValue([
      { video: { videoId: ID1, title: 'One' }, error: null, errorMessage: null },
      { video: { videoId: ID2, title: 'Two' }, error: null, errorMessage: null },
    ])
    mocks.createRows.mockResolvedValue([
      { id: 'imp-1', youtubeVideoId: ID1, title: 'One', status: 'QUEUED' },
      { id: 'imp-2', youtubeVideoId: ID2, title: 'Two', status: 'QUEUED' },
    ])
    const res = await post({ videoIds: [ID1, ID2], rightsConfirmed: true })
    expect(res.status).toBe(201)
    expect(mocks.createRows).toHaveBeenCalledWith(
      expect.objectContaining({
        producerId: 'producer-1',
        channelId: 'UC-owned',
        rightsConfirmedAt: expect.any(Date),
      }),
    )
    expect(mocks.enqueue).toHaveBeenCalledWith('imp-1')
    expect(mocks.enqueue).toHaveBeenCalledWith('imp-2')
    expect(mocks.enqueue).toHaveBeenCalledTimes(2)
    const enqueuedArgs = mocks.enqueue.mock.calls.flat()
    expect(enqueuedArgs.join(' ')).not.toContain('secret-access-token')
    const data = await res.json()
    expect(data.imports).toHaveLength(2)
  })
})
