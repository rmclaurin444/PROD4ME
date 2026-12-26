import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { getAppUrl } from '@/lib/app-url'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import { getMyChannel } from '@/lib/youtube/api'
import { statesMatch } from '@/lib/sso/link-intent'
import {
  YOUTUBE_OAUTH_STATE_COOKIE,
  YOUTUBE_SCOPE,
  YOUTUBE_TOKEN_COOKIE,
  YOUTUBE_TOKEN_MAX_TTL_MS,
  encryptYouTubeToken,
  exchangeYouTubeCode,
  getYouTubeCredentials,
  verifyYouTubeOAuthIntent,
  youtubeRedirectUri,
} from '@/lib/youtube/oauth'

function uploadRedirect(status: 'connected' | 'error' | 'cancelled', clearState = true) {
  const target = new URL('/', getAppUrl())
  target.searchParams.set('open', 'upload')
  target.searchParams.set('youtube', status)
  const response = NextResponse.redirect(target)
  if (clearState) {
    response.cookies.set(YOUTUBE_OAUTH_STATE_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/api/youtube/oauth',
      maxAge: 0,
    })
  }
  return response
}

/** GET /api/youtube/oauth/callback — exchanges the code and sets an encrypted token cookie. */
export async function GET(request: Request) {
  if (!getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const url = new URL(request.url)
  const cookieStore = await cookies()
  const intent = verifyYouTubeOAuthIntent(cookieStore.get(YOUTUBE_OAUTH_STATE_COOKIE)?.value)
  if (!intent) return uploadRedirect('error')

  if (url.searchParams.get('error')) return uploadRedirect('cancelled')

  const state = url.searchParams.get('state') ?? ''
  const code = url.searchParams.get('code') ?? ''
  if (!code || !state || !statesMatch(state, intent.state)) return uploadRedirect('error')

  const session = await auth()
  if (!session?.user?.id || session.user.id !== intent.userId) return uploadRedirect('error')
  if (session.user.role !== 'PRODUCER') return uploadRedirect('error')

  const creds = getYouTubeCredentials()
  if (!creds) return uploadRedirect('error')

  let exchange
  try {
    exchange = await exchangeYouTubeCode({
      code,
      clientId: creds.clientId,
      clientSecret: creds.clientSecret,
      redirectUri: youtubeRedirectUri(),
      verifier: intent.verifier,
    })
  } catch {
    return uploadRedirect('error')
  }
  if (!exchange) return uploadRedirect('error')
  const granted = exchange.scope.split(/\s+/).filter(Boolean)
  if (granted.length > 0 && !granted.includes(YOUTUBE_SCOPE)) return uploadRedirect('error')

  let channel
  try {
    channel = await getMyChannel(exchange.accessToken)
  } catch {
    return uploadRedirect('error')
  }
  if (!channel) return uploadRedirect('error')

  const ttlMs = Math.min(
    YOUTUBE_TOKEN_MAX_TTL_MS,
    Math.max(60_000, Math.floor(exchange.expiresIn * 1000)),
  )
  const cookieValue = encryptYouTubeToken({
    userId: session.user.id,
    accessToken: exchange.accessToken,
    channelId: channel.channelId,
    channelTitle: channel.channelTitle,
    uploadsPlaylistId: channel.uploadsPlaylistId,
    exp: Date.now() + ttlMs,
  })
  const response = uploadRedirect('connected')
  response.cookies.set(YOUTUBE_TOKEN_COOKIE, cookieValue, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/youtube',
    maxAge: Math.floor(ttlMs / 1000),
  })
  return response
}
