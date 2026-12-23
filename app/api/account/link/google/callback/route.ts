import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { getAppUrl } from '@/lib/app-url'
import { getGoogleCredentials } from '@/lib/sso/config'
import { linkGoogleIdentityToUser } from '@/lib/sso/identity'
import {
  GOOGLE_LINK_COOKIE,
  statesMatch,
  verifyGoogleLinkIntent,
} from '@/lib/sso/link-intent'
import { canTrustGoogleEmail, parseGoogleProfile } from '@/lib/sso/profile'

function settingsResult(status: string) {
  const target = new URL('/', getAppUrl())
  target.searchParams.set('open', 'settings')
  target.searchParams.set('section', 'connected-accounts')
  target.searchParams.set('google', status)
  const response = NextResponse.redirect(target)
  response.cookies.set(GOOGLE_LINK_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/account/link/google',
    maxAge: 0,
  })
  return response
}

/**
 * GET /api/account/link/google/callback — completes explicit Google linking.
 * Validates the signed state cookie, PKCE verifier, current session and
 * Google's verified email before inserting the AuthIdentity row.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const cookieStore = await cookies()
  const intent = verifyGoogleLinkIntent(cookieStore.get(GOOGLE_LINK_COOKIE)?.value)
  if (!intent) return settingsResult('expired')

  if (url.searchParams.get('error')) return settingsResult('cancelled')

  const state = url.searchParams.get('state') ?? ''
  const code = url.searchParams.get('code') ?? ''
  if (!code || !state || !statesMatch(state, intent.state)) {
    return settingsResult('error')
  }

  const session = await auth()
  if (!session?.user?.id || session.user.id !== intent.userId) {
    return settingsResult('expired')
  }

  const creds = getGoogleCredentials()
  if (!creds) return settingsResult('error')

  const redirectUri = new URL('/api/account/link/google/callback', getAppUrl()).toString()

  let profile: ReturnType<typeof parseGoogleProfile> = null
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: intent.verifier,
      }),
      cache: 'no-store',
    })
    if (!tokenResponse.ok) {
      console.error('Google link token exchange failed:', tokenResponse.status)
      return settingsResult('error')
    }
    const tokenData = (await tokenResponse.json()) as { access_token?: unknown }
    if (typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
      return settingsResult('error')
    }

    const infoResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      cache: 'no-store',
    })
    if (!infoResponse.ok) {
      console.error('Google link userinfo failed:', infoResponse.status)
      return settingsResult('error')
    }
    const info = (await infoResponse.json()) as Record<string, unknown>
    profile = parseGoogleProfile({
      sub: info.sub,
      email: info.email,
      name: info.name,
      given_name: info.given_name,
      email_verified: info.email_verified,
    })
  } catch (error) {
    console.error('Google link exchange error:', error instanceof Error ? error.message : 'unknown')
    return settingsResult('error')
  }

  if (!canTrustGoogleEmail(profile)) return settingsResult('unverified')

  const linked = await linkGoogleIdentityToUser(intent.userId, profile)
  if (linked.status === 'conflict') return settingsResult('already_linked')
  if (linked.status === 'missing_user') return settingsResult('error')
  return settingsResult('linked')
}
