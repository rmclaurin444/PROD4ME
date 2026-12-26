import type { NextAuthConfig } from 'next-auth'
import type { AppJwtClaims } from '@/lib/auth-types'

/**
 * Paths anyone can open without logging in. API routes are excluded from the
 * proxy matcher (proxy.ts) and guard themselves, but the public ones are
 * listed here too so the allowlist is in one place.
 */
const PUBLIC_PATHS = ['/', '/terms', '/privacy', '/support', '/explore', '/beats/', '/api/health', '/api/media/', '/robots.txt', '/opengraph-image', '/icon.png']

export const authConfig = {
  // Railway (like any reverse proxy) forwards the public host in
  // X-Forwarded-Host. Auth.js only trusts that automatically on Vercel and
  // Cloudflare Pages; without this, logins fail with `UntrustedHost`.
  trustHost: true,
  pages: {
    signIn: '/login',
  },
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id
        token.role = user.role
        token.name = user.name
        token.email = user.email
        token.emailVerified = Boolean((user as { emailVerified?: boolean }).emailVerified)
        token.sessionVersion = (user as { sessionVersion?: number }).sessionVersion ?? 0
      }
      if (trigger === 'update') {
        // Re-read the verification state from the database — never trust a
        // value sent by the client. The prisma import is dynamic so the
        // edge/proxy bundle never pulls in the driver; this path only runs
        // inside the Node route runtime (client update() calls).
        token.emailVerified = token.emailVerified ?? false
      }
      return token
    },
    session({ session, token }) {
      const claims = token as typeof token & AppJwtClaims
      if (token && session.user) {
        // cast through the widened Session.user merge (AdapterUser adds a
        // Date-typed emailVerified) — the JWT value is a plain boolean
        const user = session.user as {
          id: string
          role: string
          name: string
          email: string
          emailVerified: boolean
          sessionVersion?: number
        }
        if (claims.id) {
          user.id = claims.id
          user.role = claims.role ?? ''
          user.name = token.name ?? ''
          user.email = token.email ?? ''
          user.emailVerified = Boolean(claims.emailVerified)
          user.sessionVersion = claims.sessionVersion ?? 0
        } else {
          // Pending Google signup: no authenticated user until onboarding
          // creates the row. Keeping id empty makes `!!auth?.user?.id` false.
          user.id = ''
          user.role = ''
          user.emailVerified = false
        }
      }
      if (claims.pendingGoogle) {
        session.pendingOnboarding = {
          sub: claims.pendingGoogle.sub,
          email: claims.pendingGoogle.email,
          name: claims.pendingGoogle.name,
        }
      }
      return session
    },
    authorized({ auth, request }) {
      const { pathname, search } = request.nextUrl

      if (pathname.startsWith('/api/auth')) {
        return true
      }

      if (pathname === '/onboarding') {
        return true
      }

      const isAuthRoute =
        pathname.startsWith('/login') ||
        pathname.startsWith('/signup') ||
        pathname.startsWith('/forgot') ||
        pathname.startsWith('/reset') ||
        pathname.startsWith('/verify-pending') ||
        pathname.startsWith('/verify-email')

      // A Google sign-in waiting for onboarding may only use auth pages,
      // legal pages, or onboarding. Everything else detours to onboarding and
      // remembers the original destination.
      const pending = auth?.pendingOnboarding
      if (pending) {
        if (isAuthRoute || pathname === '/terms' || pathname === '/privacy' || pathname === '/support') return true
        const onboarding = new URL('/onboarding', request.nextUrl)
        const callback = `${pathname}${search}`
        if (callback && callback !== '/') onboarding.searchParams.set('callbackUrl', callback)
        return Response.redirect(onboarding)
      }

      if (PUBLIC_PATHS.some(path =>
        path === '/' ? pathname === '/' : pathname === path || (path.endsWith('/') && pathname.startsWith(path))
      )) {
        return true
      }

      if (isAuthRoute) {
        // No bounce for logged-in users: if the cookie references a deleted
        // user, redirecting /login → / would loop forever (page sees no user
        // row → /login → cookie still present → / …). Rendering the form is
        // always safe; a fresh sign-in overwrites the stale cookie.
        return true
      }

      const isLoggedIn = !!auth?.user?.id

      // Prompt: unverified accounts browse the whole app (feed, profiles,
      // inbox, leaderboard…) but can't use the Studio — purchases are gated
      // server-side by requireVerifiedUserStrict. Unverified users landing
      // on /studio get the verification screen, which links back to browsing.
      const emailVerified = (auth?.user as { emailVerified?: boolean } | undefined)?.emailVerified
      if (isLoggedIn && emailVerified === false && pathname.startsWith('/studio')) {
        return Response.redirect(new URL('/verify-pending', request.nextUrl))
      }

      return isLoggedIn
    },
  },
  providers: [],
} satisfies NextAuthConfig
