import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  update: vi.fn(),
  deleteObject: vi.fn(),
  referenced: vi.fn(),
}))

vi.mock('../prisma.ts', () => ({
  prisma: {
    youTubeImport: {
      findMany: mocks.findMany,
      update: mocks.update,
    },
  },
}))
vi.mock('../storage.ts', () => ({
  BUCKET_AUDIO: 'audio-bucket',
  BUCKET_ARTWORK: 'art-bucket',
  deleteObject: mocks.deleteObject,
  keyBelongsTo: (key: string, prefix: string, userId: string) =>
    key.startsWith(`${prefix}/${userId}/`),
}))
vi.mock('./imports.ts', () => ({ importFilesReferencedByBeat: mocks.referenced }))

import { cleanupExpiredYouTubeImports } from './cleanup'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.deleteObject.mockResolvedValue({})
  mocks.update.mockResolvedValue({})
})

describe('cleanupExpiredYouTubeImports', () => {
  const now = new Date('2026-12-27T00:00:00Z')

  it('deletes expired unpublished unreferenced files and marks EXPIRED', async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: 'imp-1',
        producerId: 'user-1',
        status: 'READY',
        beatId: null,
        expiresAt: new Date('2026-12-26T23:00:00Z'),
        audioKey: 'audio/user-1/a.mp3',
        artKey: 'artwork/user-1/a.jpg',
        sourceKey: 'imports/user-1/src.mp4',
      },
    ])
    mocks.referenced.mockResolvedValue(false)
    const result = await cleanupExpiredYouTubeImports(now)
    expect(result).toEqual({ expired: 1, skippedReferenced: 0 })
    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { beatId: null, status: { not: 'EXPIRED' }, expiresAt: { lte: now } },
      }),
    )
    expect(mocks.deleteObject).toHaveBeenCalledWith({ bucket: 'audio-bucket', key: 'audio/user-1/a.mp3' })
    expect(mocks.deleteObject).toHaveBeenCalledWith({ bucket: 'audio-bucket', key: 'imports/user-1/src.mp4' })
    expect(mocks.deleteObject).toHaveBeenCalledWith({ bucket: 'art-bucket', key: 'artwork/user-1/a.jpg' })
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'imp-1' },
      data: { status: 'EXPIRED', errorCode: null, errorMessage: null },
    })
  })

  it('never deletes a file referenced by a published beat', async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: 'imp-2',
        producerId: 'user-1',
        status: 'READY',
        beatId: null,
        expiresAt: new Date('2026-12-26T23:00:00Z'),
        audioKey: 'audio/user-1/published.mp3',
        artKey: 'artwork/user-1/published.jpg',
        sourceKey: null,
      },
    ])
    mocks.referenced.mockResolvedValue(true)
    const result = await cleanupExpiredYouTubeImports(now)
    expect(result).toEqual({ expired: 0, skippedReferenced: 1 })
    expect(mocks.deleteObject).not.toHaveBeenCalled()
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
