import { prisma } from '@/lib/prisma'
import { getOrCreateGenreTags, incrementGenreInterestCounts } from '@/lib/tags'
import {
  GOOGLE_PROVIDER,
  isUniqueConstraintError,
  type PendingGoogleSignIn,
} from '@/lib/sso/identity'
import { validateSsoOnboardingInput } from '@/lib/sso/validation'

export type CompleteOnboardingResult =
  | {
      ok: true
      user: { id: string; name: string; email: string; username: string; role: string }
    }
  | {
      ok: false
      status: number
      error: string
      field?: string
      existingEmail?: boolean
    }

/** Creates the User + Google identity from a verified pending sign-in. */
export async function completeGoogleOnboarding(
  pending: PendingGoogleSignIn,
  rawInput: unknown,
): Promise<CompleteOnboardingResult> {
  if (!pending.emailVerified) {
    return { ok: false, status: 403, error: 'Google did not verify this email address.' }
  }

  const validation = validateSsoOnboardingInput(rawInput)
  if (validation.error) {
    return {
      ok: false,
      status: 400,
      error: validation.error.error,
      field: validation.error.field,
    }
  }
  const { name, username, phone, role, genres } = validation.value

  const existingEmail = await prisma.user.findUnique({ where: { email: pending.email } })
  if (existingEmail) {
    return {
      ok: false,
      status: 409,
      error: 'An account with this email already exists. Log in to continue.',
      existingEmail: true,
    }
  }

  const [existingUsername, existingPhone] = await Promise.all([
    prisma.user.findUnique({ where: { username } }),
    phone ? prisma.user.findUnique({ where: { phone } }) : Promise.resolve(null),
  ])
  if (existingUsername) {
    return { ok: false, status: 400, error: 'That username is taken', field: 'username' }
  }
  if (existingPhone) {
    return { ok: false, status: 400, error: 'An account with this phone already exists', field: 'phone' }
  }

  const genreTags = await getOrCreateGenreTags(genres)
  const genreTagIds = genreTags.map(tag => tag.id)

  try {
    const user = await prisma.user.create({
      data: {
        name,
        email: pending.email,
        password: null,
        role,
        username,
        phone,
        emailVerifiedAt: new Date(),
        bio: role === 'PRODUCER' ? 'Producer on PROD4ME.' : 'Artist on PROD4ME.',
        identities: {
          create: {
            provider: GOOGLE_PROVIDER,
            providerAccountId: pending.sub,
          },
        },
        ...(role === 'ARTIST' && genreTagIds.length > 0
          ? { interests: { connect: genreTagIds.map(id => ({ id })) } }
          : {}),
      },
      select: { id: true, name: true, email: true, username: true, role: true },
    })
    if (role === 'ARTIST') await incrementGenreInterestCounts(genreTagIds)
    return { ok: true, user }
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    const target = (error as { meta?: { target?: string[] | string } }).meta?.target ?? []
    const fields = Array.isArray(target) ? target : [String(target)]
    if (fields.some(f => f.includes('email'))) {
      return {
        ok: false,
        status: 409,
        error: 'An account with this email already exists. Log in to continue.',
        existingEmail: true,
      }
    }
    if (fields.some(f => f.includes('username'))) {
      return { ok: false, status: 400, error: 'That username is taken', field: 'username' }
    }
    if (fields.some(f => f.includes('phone'))) {
      return { ok: false, status: 400, error: 'An account with this phone already exists', field: 'phone' }
    }
    if (fields.some(f => f.includes('providerAccountId'))) {
      return {
        ok: false,
        status: 409,
        error: 'This Google account was already linked. Try signing in again.',
      }
    }
    return { ok: false, status: 400, error: 'Could not create your account. Check your details and try again.' }
  }
}
