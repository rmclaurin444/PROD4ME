import NextAuth, { type NextAuthConfig } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { authConfig } from '@/lib/auth.config'
import type { AppJwtClaims } from '@/lib/auth-types'
import { normalizePhone } from '@/lib/username'
import { normalizeEmail } from '@/lib/normalize-email'
import { checkRateLimit } from '@/lib/rate-limit'
import { getGoogleCredentials } from '@/lib/sso/config'
import { canTrustGoogleEmail, parseGoogleProfile } from '@/lib/sso/profile'
import { findLinkedGoogleUser, resolveGoogleSignIn } from '@/lib/sso/identity'

/**
 * Login rate limiting: 10 attempts per 15 minutes per identifier, stored in
 * Postgres (lib/rate-limit.ts) so it survives restarts and deploys.
 */
const LOGIN_WINDOW_MS = 15 * 60 * 1000
const MAX_LOGIN_ATTEMPTS = 10

async function loginRateLimited(identifier: string) {
  const { ok } = await checkRateLimit(`login:${identifier}`, MAX_LOGIN_ATTEMPTS, LOGIN_WINDOW_MS)
  return !ok
}

const googleCredentials = getGoogleCredentials()

const providers: NextAuthConfig['providers'] = [
  Credentials({
    credentials: {
      identifier: { label: 'Email, username, or phone', type: 'text' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials) {
      const identifier =
        typeof credentials?.identifier === 'string' ? normalizeEmail(credentials.identifier) : ''
      const password = typeof credentials?.password === 'string' ? credentials.password : ''
      if (!identifier || !password) return null
      if (await loginRateLimited(identifier)) return null

      let user: {
        id: string
        email: string
        name: string
        role: string
        password: string | null
        phoneVerifiedAt: Date | null
        emailVerifiedAt: Date | null
        suspendedAt: Date | null
        sessionVersion: number
      } | null = null

      if (identifier.includes('@')) {
        user = await prisma.user.findUnique({ where: { email: identifier } })
      } else if (identifier.startsWith('+') || /^[\d\s().-]{7,}$/.test(identifier)) {
        const phone = normalizePhone(identifier)
        if (phone) {
          const byPhone = await prisma.user.findUnique({ where: { phone } })
          // phone login only for verified numbers
          if (byPhone && byPhone.phoneVerifiedAt) user = byPhone
        }
      } else {
        user = await prisma.user.findUnique({ where: { username: identifier } })
      }

      if (!user || user.suspendedAt) return null
      // Google-created accounts start without a password and must use Google
      // (or set a password in Settings) instead of password login.
      if (!user.password) return null
      const passwordsMatch = await bcrypt.compare(password, user.password)
      if (!passwordsMatch) return null

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        emailVerified: !!user.emailVerifiedAt,
        sessionVersion: user.sessionVersion,
      }
    },
  }),
  ...(googleCredentials
    ? [
        Google({
          clientId: googleCredentials.clientId,
          clientSecret: googleCredentials.clientSecret,
          authorization: { params: { prompt: 'select_account' } },
        }),
      ]
    : []),
]

/**
 * Auth.js full config (Node runtime): credentials + Google OAuth, JWT sessions.
 *
 * Google sign-in resolution lives in the jwt callback because there is no
 * Auth.js database adapter: the callback resolves provider `sub` to a linked
 * identity, auto-links a matching verified email, or stores a pending signup
 * in the encrypted JWT until /onboarding creates the User row.
 */
const nextAuth = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile }) {
      if (account?.provider === 'google') {
        const google = parseGoogleProfile(profile)
        if (!canTrustGoogleEmail(google)) {
          return '/login?error=GoogleEmailUnverified'
        }
        return true
      }
      return true
    },
    async jwt({ token, user, account, profile, trigger }) {
      const claims = token as typeof token & AppJwtClaims

      // Initial Google OAuth callback
      if (account?.provider === 'google' && profile) {
        const google = parseGoogleProfile(profile)
        if (!canTrustGoogleEmail(google)) {
          delete claims.id
          delete claims.role
          delete claims.emailVerified
          delete claims.pendingGoogle
          return token
        }

        const result = await resolveGoogleSignIn(google)
        if (result.status === 'user') {
          const dbUser = result.user
          claims.id = dbUser.id
          token.sub = dbUser.id
          claims.role = dbUser.role
          token.name = dbUser.name
          token.email = dbUser.email
          claims.emailVerified = Boolean(dbUser.emailVerifiedAt)
          claims.sessionVersion = dbUser.sessionVersion
          delete claims.pendingGoogle
        } else if (result.status === 'pending') {
          claims.pendingGoogle = result.pending
          token.name = result.pending.name
          token.email = result.pending.email
          delete claims.id
          delete claims.role
          delete claims.emailVerified
          delete token.sub
        } else {
          delete claims.id
          delete claims.role
          delete claims.emailVerified
          delete claims.pendingGoogle
        }
        return token
      }

      // Credentials login
      if (user) {
        claims.id = user.id
        claims.role = user.role
        token.name = user.name
        token.email = user.email
        claims.emailVerified = Boolean((user as { emailVerified?: boolean }).emailVerified)
        claims.sessionVersion = (user as { sessionVersion?: number }).sessionVersion ?? 0
        delete claims.pendingGoogle
      }

      // Onboarding completed: promote the pending Google JWT to a full session.
      if (trigger === 'update' && !claims.id && claims.pendingGoogle) {
        const dbUser = await findLinkedGoogleUser(claims.pendingGoogle.sub)
        if (dbUser) {
          claims.id = dbUser.id
          token.sub = dbUser.id
          claims.role = dbUser.role
          token.name = dbUser.name
          token.email = dbUser.email
          claims.emailVerified = Boolean(dbUser.emailVerifiedAt)
          claims.sessionVersion = dbUser.sessionVersion
          delete claims.pendingGoogle
          return token
        }
      }

      if (trigger === 'update' && claims.id) {
        // The server re-reads account state from the database — never trust a
        // value sent by the client.
        const dbUser = await prisma.user.findUnique({
          where: { id: claims.id },
          select: { emailVerifiedAt: true, email: true, name: true, role: true, sessionVersion: true, suspendedAt: true },
        })
        if (dbUser && !dbUser.suspendedAt) {
          claims.emailVerified = !!dbUser.emailVerifiedAt
          token.email = dbUser.email
          token.name = dbUser.name
          claims.role = dbUser.role
          claims.sessionVersion = dbUser.sessionVersion
        }
      }
      return token
    },
  },
})
export const handlers = nextAuth.handlers
export const signIn = nextAuth.signIn
export const signOut = nextAuth.signOut
export const unstable_update = nextAuth.unstable_update
/**
 * Auth.js session access with one extra server-side check: suspended accounts
 * and stale session versions (force logout) are treated as signed out.
 */
export async function auth() {
  const session = await nextAuth.auth()
  if (!session?.user?.id) return session
  const row = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { suspendedAt: true, sessionVersion: true },
  })
  if (!row || row.suspendedAt) return null
  if (row.sessionVersion !== (session.user.sessionVersion ?? 0)) return null
  return session
}
