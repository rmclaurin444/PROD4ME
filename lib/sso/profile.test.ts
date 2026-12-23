import { describe, expect, it } from 'vitest'
import { canTrustGoogleEmail, parseGoogleProfile } from './profile'

describe('parseGoogleProfile', () => {
  it('normalizes a verified Google profile', () => {
    const profile = parseGoogleProfile({
      sub: 'google-sub-1',
      email: '  Artist@Example.COM ',
      name: 'Artist Name',
      email_verified: true,
    })
    expect(profile).toEqual({
      sub: 'google-sub-1',
      email: 'artist@example.com',
      name: 'Artist Name',
      emailVerified: true,
    })
    expect(canTrustGoogleEmail(profile)).toBe(true)
  })

  it('does not trust missing or false email_verified', () => {
    expect(
      canTrustGoogleEmail(
        parseGoogleProfile({ sub: 's', email: 'a@example.com', email_verified: false }),
      ),
    ).toBe(false)
    expect(canTrustGoogleEmail(parseGoogleProfile({ sub: 's', email: 'a@example.com' }))).toBe(false)
  })

  it('rejects profiles without a subject or email', () => {
    expect(parseGoogleProfile({ sub: '', email: 'a@example.com', email_verified: true })).toBeNull()
    expect(parseGoogleProfile({ sub: 's', email: '', email_verified: true })).toBeNull()
    expect(parseGoogleProfile(null)).toBeNull()
  })
})
