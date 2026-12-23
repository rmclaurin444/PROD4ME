import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { getAppUrl } from '@/lib/app-url'
import { getGoogleCredentials } from '@/lib/sso/config'
import {
  createGoogleLinkIntent,
  GOOGLE_LINK_COOKIE,
  GOOGLE_LINK_TTL_MS,
} from '@/lib/sso/link-intent'

/** GET /api/account/link/google/start — begins explicit Google linking. */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    const login = new URL('/login', getAppUrl())
    login.searchParams.set('callbackUrl', '/?open=settings&section=connected-accounts')
    return NextResponse.redirect(login)
  }

  const creds = getGoogleCredentials()
  if (!creds) {
    return NextResponse.json({ error: 'Google sign-in is not configured' }, { status: 404 })
  }

  const intent = createGoogleLinkIntent(session.user.id)
  const redirectUri = new URL('/api/account/link/google/callback', getAppUrl()).toString()
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', creds.clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', intent.state)
  url.searchParams.set('code_challenge', intent.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('prompt', 'select_account')

  const response = NextResponse.redirect(url)
  response.cookies.set(GOOGLE_LINK_COOKIE, intent.cookieValue, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/account/link/google',
    maxAge: Math.floor(GOOGLE_LINK_TTL_MS / 1000),
  })
  return response
}
