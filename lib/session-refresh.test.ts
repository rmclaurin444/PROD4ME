import { describe, expect, it, vi } from 'vitest'
import type { Session } from 'next-auth'
import { refreshVerifiedSession } from './session-refresh'

function sessionWith(emailVerified: boolean): Session {
  return {
    user: { id: 'u1', email: 'a@example.com', emailVerified },
    expires: new Date(Date.now() + 60_000).toISOString(),
  } as Session
}

describe('refreshVerifiedSession', () => {
  it('accepts the first update that returns a verified session', async () => {
    const update = vi.fn().mockResolvedValue(sessionWith(true))
    const sleep = vi.fn().mockResolvedValue(undefined)
    await expect(
      refreshVerifiedSession(() => update, { attempts: 3, delayMs: 1, sleep }),
    ).resolves.toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('retries when SessionProvider.update returns undefined while loading', async () => {
    const stale = vi.fn().mockResolvedValue(undefined)
    const ready = vi.fn().mockResolvedValue(sessionWith(true))
    let current = stale
    const sleep = vi.fn(async () => {
      current = ready
    })
    await expect(
      refreshVerifiedSession(() => current, { attempts: 3, delayMs: 1, sleep }),
    ).resolves.toBe(true)
    expect(stale).toHaveBeenCalledTimes(1)
    expect(ready).toHaveBeenCalledTimes(1)
  })

  it('retries when update returns a still-unverified session or throws', async () => {
    const update = vi
      .fn()
      .mockResolvedValueOnce(sessionWith(false))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(sessionWith(true))
    const sleep = vi.fn().mockResolvedValue(undefined)
    await expect(
      refreshVerifiedSession(() => update, { attempts: 4, delayMs: 1, sleep }),
    ).resolves.toBe(true)
    expect(update).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('returns false after exhausting attempts', async () => {
    const update = vi.fn().mockResolvedValue(undefined)
    const sleep = vi.fn().mockResolvedValue(undefined)
    await expect(
      refreshVerifiedSession(() => update, { attempts: 3, delayMs: 1, sleep }),
    ).resolves.toBe(false)
    expect(update).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('times out a hung session request instead of spinning forever', async () => {
    const update = vi.fn(() => new Promise<null>(() => {}))
    const sleep = vi.fn().mockResolvedValue(undefined)
    await expect(
      refreshVerifiedSession(() => update, {
        attempts: 2,
        delayMs: 1,
        attemptTimeoutMs: 5,
        deadlineMs: 1000,
        sleep,
      }),
    ).resolves.toBe(false)
    expect(update).toHaveBeenCalledTimes(2)
  })
})
