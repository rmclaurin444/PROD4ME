import { normalizeGenres, type NormalizedGenre } from '@/lib/genres'
import {
  normalizePhone,
  normalizeUsername,
  phoneError,
  usernameError,
} from '@/lib/username'

export type SsoOnboardingRole = 'PRODUCER' | 'ARTIST'

export type ValidatedSsoOnboarding = {
  name: string
  username: string
  phone: string | null
  role: SsoOnboardingRole
  genres: NormalizedGenre[]
}

export type SsoOnboardingValidationError = {
  error: string
  field: 'name' | 'username' | 'phone' | 'role' | 'genres'
}

/** Validates the fields collected on /onboarding for a pending Google signup. */
export function validateSsoOnboardingInput(
  raw: unknown,
): { value: ValidatedSsoOnboarding; error: null } | { value: null; error: SsoOnboardingValidationError } {
  if (!raw || typeof raw !== 'object') {
    return { value: null, error: { error: 'Invalid request body', field: 'name' } }
  }
  const body = raw as Record<string, unknown>

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) return { value: null, error: { error: 'Name is required', field: 'name' } }

  const username = typeof body.username === 'string' ? normalizeUsername(body.username) : ''
  const usernameErr = usernameError(username)
  if (usernameErr) return { value: null, error: { error: usernameErr, field: 'username' } }

  let phone: string | null = null
  if (body.phone !== undefined && body.phone !== null && String(body.phone).trim() !== '') {
    const rawPhone = String(body.phone)
    const pErr = phoneError(rawPhone)
    if (pErr) return { value: null, error: { error: pErr, field: 'phone' } }
    phone = normalizePhone(rawPhone)
    if (!phone) return { value: null, error: { error: 'Enter a valid phone number', field: 'phone' } }
  }

  const role = body.role
  if (role !== 'PRODUCER' && role !== 'ARTIST') {
    return { value: null, error: { error: 'You must select a role: Producer or Artist', field: 'role' } }
  }

  const rawGenres = role === 'ARTIST' ? body.genres : []
  const { genres, error: genreError } = normalizeGenres(rawGenres)
  if (genreError) return { value: null, error: { error: genreError, field: 'genres' } }

  return {
    value: { name, username, phone, role, genres },
    error: null,
  }
}
