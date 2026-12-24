import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireVerifiedUser: vi.fn(),
  findUnique: vi.fn(),
  updateUser: vi.fn(),
  tokenFindFirst: vi.fn(),
  tokenUpdate: vi.fn(),
  tokenUpdateMany: vi.fn(),
  transaction: vi.fn(),
  phoneEnabled: vi.fn(),
  twilioConfigured: vi.fn(),
  checkPhoneVerification: vi.fn(),
  devCodeHash: vi.fn((phone: string, code: string) => `hash:${phone}:${code}`),
}))

vi.mock('@/lib/auth-guards', () => ({ requireVerifiedUser: mocks.requireVerifiedUser }))
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, update: mocks.updateUser },
    verificationToken: {
      findFirst: mocks.tokenFindFirst,
      update: mocks.tokenUpdate,
      updateMany: mocks.tokenUpdateMany,
    },
    $transaction: mocks.transaction,
  },
}))
vi.mock('@/lib/sms', () => ({
  PHONE_MAX_ATTEMPTS: 5,
  phoneEnabled: mocks.phoneEnabled,
  twilioConfigured: mocks.twilioConfigured,
  checkPhoneVerification: mocks.checkPhoneVerification,
  devCodeHash: mocks.devCodeHash,
}))

import { POST } from './route'

function request(body: unknown) {
  return new Request('http://localhost/api/account/phone/verify', {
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
  mocks.findUnique.mockResolvedValue({
    id: 'user-1',
    phone: '+12025550100',
    pendingPhone: '+12025550101',
  })
  mocks.updateUser.mockResolvedValue({})
  mocks.tokenFindFirst.mockResolvedValue({
    id: 'token-1',
    attempts: 0,
    tokenHash: 'hash:+12025550101:123456',
  })
  mocks.tokenUpdate.mockResolvedValue({})
  mocks.tokenUpdateMany.mockResolvedValue({ count: 0 })
  mocks.transaction.mockResolvedValue([])
  mocks.phoneEnabled.mockReturnValue(true)
  mocks.twilioConfigured.mockReturnValue(false)
  mocks.checkPhoneVerification.mockResolvedValue(true)
})

describe('POST /api/account/phone/verify', () => {
  it('rejects when there is no pending phone', async () => {
    mocks.findUnique.mockResolvedValue({
      id: 'user-1',
      phone: '+12025550100',
      pendingPhone: null,
    })
    const res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: 'No verification in progress — request a new code.',
    })
  })

  it('verifies with Twilio even when no PHONE_VERIFY token exists', async () => {
    mocks.twilioConfigured.mockReturnValue(true)
    const res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(200)
    expect(mocks.tokenFindFirst).not.toHaveBeenCalled()
    expect(mocks.checkPhoneVerification).toHaveBeenCalledWith('+12025550101', '123456')
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        phone: '+12025550101',
        pendingPhone: null,
        phoneVerifiedAt: expect.any(Date),
      },
    })
    expect(mocks.tokenUpdateMany).toHaveBeenCalled()
  })

  it('rejects an incorrect Twilio code and keeps pending phone', async () => {
    mocks.twilioConfigured.mockReturnValue(true)
    mocks.checkPhoneVerification.mockResolvedValue(false)
    const res = await POST(request({ code: '000000' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Incorrect or expired code' })
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('maps expired Twilio code errors to 400 and other provider errors to 502', async () => {
    mocks.twilioConfigured.mockReturnValue(true)
    mocks.checkPhoneVerification.mockRejectedValueOnce({ status: 404, code: 20404 })
    let res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Incorrect or expired code' })

    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.checkPhoneVerification.mockRejectedValueOnce(new Error('network'))
    res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(502)
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('increments attempts on a wrong dev code and keeps pending phone', async () => {
    const res = await POST(request({ code: '000000' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Incorrect or expired code' })
    expect(mocks.tokenUpdate).toHaveBeenCalledWith({
      where: { id: 'token-1' },
      data: { attempts: { increment: 1 } },
    })
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('locks a dev code after five wrong attempts, even with the correct code', async () => {
    mocks.tokenFindFirst.mockResolvedValue({
      id: 'token-1',
      attempts: 5,
      tokenHash: 'hash:+12025550101:123456',
    })
    const res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({
      error: 'Too many attempts — request a new code.',
    })
    expect(mocks.tokenUpdate).not.toHaveBeenCalled()
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('verifies a correct dev code and promotes pendingPhone', async () => {
    const res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(200)
    expect(mocks.updateUser).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        phone: '+12025550101',
        pendingPhone: null,
        phoneVerifiedAt: expect.any(Date),
      },
    })
    expect(mocks.tokenUpdate).toHaveBeenCalledWith({
      where: { id: 'token-1' },
      data: { usedAt: expect.any(Date) },
    })
    expect(mocks.tokenUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        kind: 'PHONE_VERIFY',
        usedAt: null,
        id: { not: 'token-1' },
      },
      data: { usedAt: expect.any(Date) },
    })
  })

  it('rejects an expired/missing dev token', async () => {
    mocks.tokenFindFirst.mockResolvedValue(null)
    const res = await POST(request({ code: '123456' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: 'No verification in progress — request a new code.',
    })
  })
})
