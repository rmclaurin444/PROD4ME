import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireVerifiedUser: vi.fn(),
  findUnique: vi.fn(),
  findFirstUser: vi.fn(),
  updateUser: vi.fn(),
  tokenFindFirst: vi.fn(),
  tokenCount: vi.fn(),
  tokenCreate: vi.fn(),
  tokenUpdateMany: vi.fn(),
  transaction: vi.fn(),
  compare: vi.fn(),
  phoneEnabled: vi.fn(),
  twilioConfigured: vi.fn(),
  startPhoneVerification: vi.fn(),
  devCodeHash: vi.fn((phone: string, code: string) => `hash:${phone}:${code}`),
  normalizePhone: vi.fn((raw: string) => raw.trim()),
  phoneError: vi.fn(() => null as string | null),
}))

vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: mocks.findUnique,
      findFirst: mocks.findFirstUser,
      update: mocks.updateUser,
    },
    verificationToken: {
      findFirst: mocks.tokenFindFirst,
      count: mocks.tokenCount,
      create: mocks.tokenCreate,
      updateMany: mocks.tokenUpdateMany,
    },
    $transaction: mocks.transaction,
  },
}))
vi.mock('bcryptjs', () => ({ default: { compare: mocks.compare } }))
vi.mock('@/lib/sms', () => ({
  PHONE_CODE_TTL_MS: 10 * 60 * 1000,
  PHONE_RESEND_COOLDOWN_MS: 60 * 1000,
  PHONE_SEND_WINDOW_MS: 60 * 60 * 1000,
  PHONE_MAX_SENDS_PER_WINDOW: 5,
  PHONE_MAX_ATTEMPTS: 5,
  phoneEnabled: mocks.phoneEnabled,
  twilioConfigured: mocks.twilioConfigured,
  startPhoneVerification: mocks.startPhoneVerification,
  devCodeHash: mocks.devCodeHash,
}))
vi.mock('@/lib/username', () => ({
  normalizePhone: mocks.normalizePhone,
  phoneError: mocks.phoneError,
}))

import { DELETE, POST } from './route'
import { Prisma } from '@prisma/client'

function request(body: unknown, method = 'POST') {
  return new Request('http://localhost/api/account/phone', {
    method,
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
  mocks.findUnique.mockResolvedValue({
    id: 'user-1',
    password: 'hash',
    phone: null,
    phoneVerifiedAt: null,
    pendingPhone: null,
  })
  mocks.findFirstUser.mockResolvedValue(null)
  mocks.updateUser.mockResolvedValue({})
  mocks.tokenFindFirst.mockResolvedValue(null)
  mocks.tokenCount.mockResolvedValue(0)
  mocks.tokenCreate.mockResolvedValue({})
  mocks.tokenUpdateMany.mockResolvedValue({ count: 0 })
  mocks.transaction.mockResolvedValue([])
  mocks.compare.mockResolvedValue(true)
  mocks.phoneEnabled.mockReturnValue(true)
  mocks.twilioConfigured.mockReturnValue(false)
  mocks.startPhoneVerification.mockResolvedValue({ devCode: '123456' })
  mocks.phoneError.mockReturnValue(null)
  mocks.normalizePhone.mockImplementation((raw: string) => raw.trim())
})

describe('POST /api/account/phone', () => {
  it('rejects a wrong current password without sending a code', async () => {
    mocks.compare.mockResolvedValue(false)
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'bad' }))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'Incorrect password' })
    expect(mocks.startPhoneVerification).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  it('rejects an invalid phone without sending a code', async () => {
    mocks.phoneError.mockReturnValue('Enter a valid phone number')
    const res = await POST(request({ phone: 'nope', currentPassword: 'pw' }))
    expect(res.status).toBe(400)
    expect(mocks.startPhoneVerification).not.toHaveBeenCalled()
  })

  it('stores pendingPhone and a hashed dev token without replacing the verified phone', async () => {
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      ok: true,
      pendingPhone: '+12025550101',
      devCode: '123456',
    })
    expect(mocks.startPhoneVerification).toHaveBeenCalledWith('+12025550101')
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { pendingPhone: '+12025550101' },
    })
    expect(mocks.tokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', kind: 'PHONE_VERIFY', usedAt: null },
      data: { usedAt: expect.any(Date) },
    })
    expect(mocks.tokenCreate).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        kind: 'PHONE_VERIFY',
        tokenHash: 'hash:+12025550101:123456',
        target: '+12025550101',
        expiresAt: expect.any(Date),
      },
    })
  })

  it('allows resend using pendingPhone without requiring a password', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      password: 'hash',
      phone: null,
      phoneVerifiedAt: null,
      pendingPhone: '+12025550101',
    })
    const res = await POST(request({ resend: true }))
    expect(res.status).toBe(200)
    expect(mocks.compare).not.toHaveBeenCalled()
    expect(mocks.startPhoneVerification).toHaveBeenCalledWith('+12025550101')
    expect(mocks.updateUser).toHaveBeenCalled()
  })

  it('enforces the resend cooldown and hourly send cap', async () => {
    mocks.tokenFindFirst.mockResolvedValue({ id: 'recent' })
    let res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(429)
    expect(mocks.startPhoneVerification).not.toHaveBeenCalled()

    mocks.tokenFindFirst.mockResolvedValue(null)
    mocks.tokenCount.mockResolvedValue(5)
    res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(429)
    expect(mocks.startPhoneVerification).not.toHaveBeenCalled()
  })

  it('rejects duplicate phone numbers on another account', async () => {
    mocks.findFirstUser.mockResolvedValue({ id: 'other' })
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'An account with this phone already exists' })
    expect(mocks.startPhoneVerification).not.toHaveBeenCalled()
  })

  it('leaves account state untouched when Twilio send fails', async () => {
    mocks.twilioConfigured.mockReturnValue(true)
    mocks.startPhoneVerification.mockResolvedValue({})
    mocks.startPhoneVerification.mockRejectedValueOnce(new Error('twilio down'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({
      error: 'Could not send verification code. Try again.',
    })
    expect(mocks.updateUser).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  it('records a used audit row and no devCode in Twilio mode', async () => {
    mocks.twilioConfigured.mockReturnValue(true)
    mocks.startPhoneVerification.mockResolvedValue({})
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, pendingPhone: '+12025550101' })
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { pendingPhone: '+12025550101' },
    })
    expect(mocks.tokenCreate).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        kind: 'PHONE_VERIFY',
        tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
        target: '+12025550101',
        expiresAt: expect.any(Date),
        usedAt: expect.any(Date),
      },
    })
    expect(mocks.tokenUpdateMany).not.toHaveBeenCalled()
  })

  it('returns duplicate error on unique pendingPhone race', async () => {
    mocks.transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['pendingPhone'] },
      })
    )
    const res = await POST(request({ phone: '+12025550101', currentPassword: 'pw' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'An account with this phone already exists' })
  })
})

describe('DELETE /api/account/phone', () => {
  it('cancels pending verification without touching the verified phone or requiring password', async () => {
    const res = await DELETE(request({ cancelPending: true }, 'DELETE'))
    expect(res.status).toBe(200)
    expect(mocks.compare).not.toHaveBeenCalled()
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { pendingPhone: null },
    })
    expect(mocks.tokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', kind: 'PHONE_VERIFY', usedAt: null },
      data: { usedAt: expect.any(Date) },
    })
  })

  it('removes the verified phone and invalidates pending tokens with password', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      password: 'hash',
      phone: '+12025550101',
    })
    const res = await DELETE(request({ currentPassword: 'pw' }, 'DELETE'))
    expect(res.status).toBe(200)
    expect(mocks.compare).toHaveBeenCalledWith('pw', 'hash')
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { phone: null, pendingPhone: null, phoneVerifiedAt: null },
    })
    expect(mocks.tokenUpdateMany).toHaveBeenCalled()
  })
})
