import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireVerifiedUser: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  sendEmail: vi.fn(),
  passwordSet: vi.fn(() => ({ subject: 'Password set' })),
}))

vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.findUnique, update: mocks.update } },
}))
vi.mock('@/lib/email', () => ({
  EMAIL_TEMPLATES: { passwordSet: mocks.passwordSet },
  sendEmail: mocks.sendEmail,
}))
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn(async () => 'hashed-password') } }))

import { POST } from './route'

function request(body: unknown) {
  return new Request('http://localhost/api/account/set-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireVerifiedUser.mockResolvedValue({
    userId: 'user-1',
    role: 'ARTIST',
    email: 'artist@example.com',
  })
  mocks.update.mockResolvedValue({})
  mocks.sendEmail.mockResolvedValue({})
  mocks.passwordSet.mockReturnValue({ subject: 'Password set' })
})

describe('POST /api/account/set-password', () => {
  it('sets a first password for a passwordless account and sends a notice', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: null,
    })
    const res = await POST(request({ newPassword: 'new-password-123' }))
    expect(res.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { password: 'hashed-password', passwordChangedAt: expect.any(Date) },
    })
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'artist@example.com' }),
    )
  })

  it('rejects accounts that already have a password', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: 'existing-hash',
    })
    const res = await POST(request({ newPassword: 'new-password-123' }))
    expect(res.status).toBe(409)
    const data = await res.json()
    expect(data.code).toBe('PASSWORD_ALREADY_SET')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects a too-short password', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'artist@example.com',
      password: null,
    })
    const res = await POST(request({ newPassword: 'short' }))
    expect(res.status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
