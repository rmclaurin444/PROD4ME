import { normalizeEmail } from '@/lib/normalize-email'

/** Stable identity data extracted from a Google OIDC profile. */
export type GoogleProfile = {
  sub: string
  email: string
  name: string
  emailVerified: boolean
}

/** Parse Google's profile claims into our normalized shape. */
export function parseGoogleProfile(profile: unknown): GoogleProfile | null {
  if (!profile || typeof profile !== 'object') return null
  const p = profile as Record<string, unknown>
  const sub = typeof p.sub === 'string' ? p.sub.trim() : ''
  const rawEmail = typeof p.email === 'string' ? normalizeEmail(p.email) : ''
  if (!sub || !rawEmail || !rawEmail.includes('@')) return null
  const name =
    (typeof p.name === 'string' && p.name.trim()) ||
    (typeof p.given_name === 'string' && p.given_name.trim()) ||
    ''
  return {
    sub,
    email: rawEmail,
    name,
    emailVerified: p.email_verified === true || p.email_verified === 'true',
  }
}

/** True only when Google explicitly says the address is verified. */
export function canTrustGoogleEmail(profile: GoogleProfile | null): profile is GoogleProfile {
  return Boolean(profile && profile.emailVerified)
}
