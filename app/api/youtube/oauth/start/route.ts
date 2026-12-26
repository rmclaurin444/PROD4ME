import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { getAppUrl } from '@/lib/app-url'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import {
  YOUTUBE_OAUTH_STATE_COOKIE,
  YOUTUBE_OAUTH_TTL_MS,
  buildYouTubeAuthUrl,
  createYouTubeOAuthIntent,
  getYouTubeCredentials,
  youtubeRedirectUri,
} from '@/lib/youtube/oauth'

/** GET /api/youtube/oauth/start — connects a YouTube channel per import. */
export async function GET() {
  const availability = getYouTubeImportAvailability()
  if (!availability.available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const session = await auth()
  if (!session?.user?.id) {
    const login = new URL('/login', getAppUrl())
    login.searchParams.set('callbackUrl', '/?open=upload')
    return NextResponse.redirect(login)
  }
  if (session.user.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can import YouTube videos' }, { status: 403 })
  }
  const creds = getYouTubeCredentials()
  if (!creds) {
    return NextResponse.json({ error: 'YouTube import is not configured' }, { status: 503 })
  }

  const intent = createYouTubeOAuthIntent(session.user.id)
  const url = buildYouTubeAuthUrl({
    clientId: creds.clientId,
    redirectUri: youtubeRedirectUri(),
    state: intent.state,
    challenge: intent.challenge,
  })
  const response = NextResponse.redirect(url)
  response.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, intent.cookieValue, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/youtube/oauth',
    maxAge: Math.floor(YOUTUBE_OAUTH_TTL_MS / 1000),
  })
  return response
}
