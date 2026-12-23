import { beforeEach, describe, expect, it } from 'vitest'
import {
  createGoogleLinkIntent,
  GOOGLE_LINK_TTL_MS,
  statesMatch,
  verifyGoogleLinkIntent,
} from './link-intent'

describe('Google link intent cookie', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'unit-test-secret-that-is-long-enough'
  })

  it('round-trips a signed intent for the user', () => {
    const created = createGoogleLinkIntent('user-1', 1_000)
    const verified = verifyGoogleLinkIntent(created.cookieValue, 2_000)
    expect(verified).toMatchObject({
      userId: 'user-1',
      state: created.state,
      verifier: created.verifier,
    })
    expect(created.challenge).not.toBe(created.verifier)
    expect(statesMatch(verified!.state, created.state)).toBe(true)
  })

  it('rejects tampered payloads and wrong secrets', () => {
    const created = createGoogleLinkIntent('user-1', 1_000)
    const tampered = `${created.cookieValue.slice(0, -2)}aa`
    expect(verifyGoogleLinkIntent(tampered, 2_000)).toBeNull()
    expect(verifyGoogleLinkIntent(created.cookieValue, 2_000, 'different-secret')).toBeNull()
    expect(verifyGoogleLinkIntent(undefined, 2_000)).toBeNull()
  })

  it('rejects expired intents', () => {
    const created = createGoogleLinkIntent('user-1', 1_000)
    expect(verifyGoogleLinkIntent(created.cookieValue, 1_000 + GOOGLE_LINK_TTL_MS + 1)).toBeNull()
  })

  it('compares states in constant time form', () => {
    expect(statesMatch('abc', 'abc')).toBe(true)
    expect(statesMatch('abc', 'abd')).toBe(false)
    expect(statesMatch('abc', 'abcd')).toBe(false)
  })
})
