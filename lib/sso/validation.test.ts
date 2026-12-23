import { describe, expect, it } from 'vitest'
import { validateSsoOnboardingInput } from './validation'

describe('validateSsoOnboardingInput', () => {
  it('accepts a full artist onboarding payload', () => {
    const result = validateSsoOnboardingInput({
      name: '  Ada Artist ',
      username: 'Ada.Artist',
      phone: '+1 (404) 555-1234',
      role: 'ARTIST',
      genres: ['Trap', 'trap', 'Jazz'],
    })
    expect(result.error).toBeNull()
    expect(result.value).toMatchObject({
      name: 'Ada Artist',
      username: 'ada.artist',
      phone: '+14045551234',
      role: 'ARTIST',
      genres: [
        { name: 'trap', slug: 'trap' },
        { name: 'jazz', slug: 'jazz' },
      ],
    })
  })

  it('accepts a producer with optional fields omitted', () => {
    const result = validateSsoOnboardingInput({
      name: 'Pat Producer',
      username: 'pat_prod',
      role: 'PRODUCER',
    })
    expect(result.error).toBeNull()
    expect(result.value).toMatchObject({ phone: null, genres: [] })
  })

  it('rejects missing role, bad username, bad phone and too many genres', () => {
    expect(
      validateSsoOnboardingInput({ name: 'A', username: 'abc', role: 'ADMIN' }).error?.field,
    ).toBe('role')
    expect(
      validateSsoOnboardingInput({ name: 'A', username: 'x', role: 'ARTIST' }).error?.field,
    ).toBe('username')
    expect(
      validateSsoOnboardingInput({
        name: 'A',
        username: 'abc',
        phone: 'not-a-phone',
        role: 'ARTIST',
      }).error?.field,
    ).toBe('phone')
    expect(
      validateSsoOnboardingInput({
        name: 'A',
        username: 'abc',
        role: 'ARTIST',
        genres: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      }).error?.field,
    ).toBe('genres')
  })
})
