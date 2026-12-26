import { prisma } from '@/lib/prisma'
import { canTrustGoogleEmail, type GoogleProfile } from '@/lib/sso/profile'

export const GOOGLE_PROVIDER = 'google'

export type SsoUserRecord = {
  id: string
  email: string
  name: string
  role: string
  emailVerifiedAt: Date | null
  sessionVersion: number
  suspendedAt: Date | null
}

export type PendingGoogleSignIn = {
  sub: string
  email: string
  name: string
  emailVerified: true
}

export type ResolveGoogleResult =
  | { status: 'user'; user: SsoUserRecord }
  | { status: 'pending'; pending: PendingGoogleSignIn }
  | { status: 'rejected' }

export function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

const userSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  emailVerifiedAt: true,
  sessionVersion: true,
  suspendedAt: true,
} as const

async function userForGoogleSub(sub: string): Promise<SsoUserRecord | null> {
  const identity = await prisma.authIdentity.findUnique({
    where: {
      provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: sub },
    },
    select: { userId: true },
  })
  if (!identity) return null
  return prisma.user.findUnique({ where: { id: identity.userId }, select: userSelect })
}

/**
 * Resolve a Google sign-in to an existing user, a new pending onboarding
 * identity, or a rejection.
 *
 * - Existing identity wins by stable Google `sub`.
 * - An unlinked identity auto-links only when Google explicitly verified the
 *   email AND a PROD4ME account has that email.
 * - Otherwise the user goes through onboarding before any User row exists.
 */
export async function resolveGoogleSignIn(profile: GoogleProfile): Promise<ResolveGoogleResult> {
  if (!canTrustGoogleEmail(profile)) return { status: 'rejected' }

  const existing = await prisma.authIdentity.findUnique({
    where: {
      provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: profile.sub },
    },
    select: { id: true, userId: true, user: { select: userSelect } },
  })
  if (existing) {
    if (existing.user.suspendedAt) return { status: 'rejected' }
    await prisma.authIdentity
      .update({
        where: { id: existing.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined)
    return { status: 'user', user: existing.user }
  }

  const byEmail = await prisma.user.findUnique({
    where: { email: profile.email },
    select: userSelect,
  })

  if (byEmail?.suspendedAt) return { status: 'rejected' }
  if (!byEmail) {
    return {
      status: 'pending',
      pending: {
        sub: profile.sub,
        email: profile.email,
        name: profile.name,
        emailVerified: true,
      },
    }
  }

  try {
    const user = await prisma.$transaction(async tx => {
      await tx.authIdentity.create({
        data: {
          userId: byEmail.id,
          provider: GOOGLE_PROVIDER,
          providerAccountId: profile.sub,
        },
      })
      if (byEmail.emailVerifiedAt) return byEmail
      return tx.user.update({
        where: { id: byEmail.id },
        data: { emailVerifiedAt: new Date() },
        select: userSelect,
      })
    })
    return { status: 'user', user }
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    // Another callback may have linked the same Google subject concurrently.
    const raced = await prisma.authIdentity.findUnique({
      where: {
        provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: profile.sub },
      },
      select: { user: { select: userSelect } },
    })
    if (raced) return { status: 'user', user: raced.user }
    throw error
  }
}

/** Look up the user linked to a pending Google sign-in after onboarding. */
export async function findLinkedGoogleUser(sub: string): Promise<SsoUserRecord | null> {
  return userForGoogleSub(sub)
}

export type LinkGoogleResult =
  | { status: 'linked'; user: SsoUserRecord }
  | { status: 'conflict' }
  | { status: 'missing_user' }

/**
 * Explicitly connect a verified Google identity to the signed-in user.
 * Any verified Google account is allowed; it must not belong to another user.
 */
export async function linkGoogleIdentityToUser(
  userId: string,
  profile: GoogleProfile,
): Promise<LinkGoogleResult> {
  if (!canTrustGoogleEmail(profile)) return { status: 'missing_user' }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: userSelect })
  if (!user) return { status: 'missing_user' }

  const existing = await prisma.authIdentity.findUnique({
    where: {
      provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: profile.sub },
    },
    select: { id: true, userId: true },
  })
  if (existing) {
    if (existing.userId !== userId) return { status: 'conflict' }
    await prisma.authIdentity.update({
      where: { id: existing.id },
      data: { lastUsedAt: new Date() },
    })
    return { status: 'linked', user }
  }

  try {
    await prisma.authIdentity.create({
      data: {
        userId,
        provider: GOOGLE_PROVIDER,
        providerAccountId: profile.sub,
      },
    })
    return { status: 'linked', user }
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error
    const raced = await prisma.authIdentity.findUnique({
      where: {
        provider_providerAccountId: { provider: GOOGLE_PROVIDER, providerAccountId: profile.sub },
      },
      select: { userId: true },
    })
    return raced?.userId === userId ? { status: 'linked', user } : { status: 'conflict' }
  }
}
