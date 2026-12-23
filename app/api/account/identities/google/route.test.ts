import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireVerifiedUser: vi.fn(),
  findUnique: vi.fn(),
  deleteMany: vi.fn(),
  sendEmail: vi.fn(),
  googleDisconnected: vi.fn(() => ({ subject: 'Google disconnected' })),
}))

vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique },
    authIdentity: { deleteMany: mocks.deleteMany },
  },
}))
vi.mock('@/lib/email', () => ({
  EMAIL_TEMPLATES: { googleDisconnected: mocks.googleDisconnected },
  sendEmail: mocks.sendEmail,
}))

import { DELETE } from './route'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireVerifiedUser.mockResolvedValue({
    userId: 'user-1',
    role: 'ARTIST',
    email: 'artist@example.com',
  })
  mocks.deleteMany.mockResolvedValue({ count: 1 })
  mocks.sendEmail.mockResolvedValue({})
  mocks.googleDisconnected.mockReturnValue({ subject: 'Google disconnected' })
})

describe('DELETE /api/account/identities/google', () => {
  it('blocks unlinking when Google is the only sign-in method', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: null,
      identities: [{ provider: 'google' }],
    })
    const res = await DELETE()
    expect(res.status).toBe(409)
    const data = await res.json()
    expect(data.code).toBe('PASSWORD_REQUIRED')
    expect(mocks.deleteMany).not.toHaveBeenCalled()
  })

  it('unlinks Google when a password exists and sends a notice', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: 'bcrypt-hash',
      identities: [{ provider: 'google' }],
    })
    const res = await DELETE()
    expect(res.status).toBe(200)
    expect(mocks.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', provider: 'google' },
    })
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'artist@example.com' }),
    )
  })

  it('is idempotent when Google is not connected', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: null,
      identities: [],
    })
    const res = await DELETE()
    expect(res.status).toBe(200)
    expect(mocks.deleteMany).not.toHaveBeenCalled()
  })
})
