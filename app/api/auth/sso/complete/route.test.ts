import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  unstableUpdate: vi.fn(),
  completeGoogleOnboarding: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  auth: mocks.auth,
  unstable_update: mocks.unstableUpdate,
}))
vi.mock('@/lib/sso/onboarding', () => ({
  completeGoogleOnboarding: mocks.completeGoogleOnboarding,
}))

import { POST } from './route'

function request(body: unknown) {
  return new Request('http://localhost/api/auth/sso/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const pendingSession = {
  user: { id: '', role: '', email: 'new@example.com', name: 'New User', emailVerified: false },
  pendingOnboarding: {
    sub: 'google-sub-1',
    email: 'new@example.com',
    name: 'New User',
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue(pendingSession)
  mocks.unstableUpdate.mockResolvedValue({})
  mocks.completeGoogleOnboarding.mockResolvedValue({
    ok: true,
    user: { id: 'u1', name: 'New User', email: 'new@example.com', username: 'newuser', role: 'PRODUCER' },
  })
})

describe('POST /api/auth/sso/complete', () => {
  it('rejects requests without a pending Google sign-up', async () => {
    mocks.auth.mockResolvedValue(null)
    const res = await POST(request({}))
    expect(res.status).toBe(401)
    const data = await res.json()
    expect(data.code).toBe('PENDING_EXPIRED')
    expect(mocks.completeGoogleOnboarding).not.toHaveBeenCalled()
  })

  it('rejects an already-authenticated account', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'existing' } })
    const res = await POST(request({}))
    expect(res.status).toBe(409)
    expect(mocks.completeGoogleOnboarding).not.toHaveBeenCalled()
  })

  it('passes pending claims from the JWT into onboarding and promotes the session', async () => {
    const payload = { name: 'New User', username: 'newuser', role: 'PRODUCER', genres: [] }
    const res = await POST(request(payload))
    expect(res.status).toBe(200)
    expect(mocks.completeGoogleOnboarding).toHaveBeenCalledWith(
      {
        sub: 'google-sub-1',
        email: 'new@example.com',
        name: 'New User',
        emailVerified: true,
      },
      payload,
    )
    expect(mocks.unstableUpdate).toHaveBeenCalledWith({})
  })

  it('returns validation failures from onboarding without promoting', async () => {
    mocks.completeGoogleOnboarding.mockResolvedValue({
      ok: false,
      status: 400,
      error: 'That username is taken',
      field: 'username',
    })
    const res = await POST(request({ username: 'taken' }))
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data).toEqual({ error: 'That username is taken', field: 'username' })
    expect(mocks.unstableUpdate).not.toHaveBeenCalled()
  })
})
