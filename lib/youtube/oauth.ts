import crypto from 'node:crypto'
import { getAppUrl } from '../app-url.ts'

export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly'
export const YOUTUBE_OAUTH_STATE_COOKIE = 'p4m_youtube_oauth_state'
export const YOUTUBE_TOKEN_COOKIE = 'p4m_youtube_token'
export const YOUTUBE_OAUTH_TTL_MS = 10 * 60 * 1000
export const YOUTUBE_TOKEN_MAX_TTL_MS = 60 * 60 * 1000

export type YouTubeCredentials = {
  clientId: string
  clientSecret: string
}

export function getYouTubeCredentials(): YouTubeCredentials | null {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim()
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

export function youtubeRedirectUri(): string {
  return new URL('/api/youtube/oauth/callback', getAppUrl()).toString()
}

function secret(): string {
  const value = process.env.AUTH_SECRET
  if (!value) throw new Error('AUTH_SECRET is not set')
  return value
}

function sign(payload: string, key: string): string {
  return crypto.createHmac('sha256', key).update(payload).digest('base64url')
}

type OAuthIntent = {
  userId: string
  state: string
  verifier: string
  exp: number
}

export function createYouTubeOAuthIntent(
  userId: string,
  now = Date.now(),
  overrides?: { state?: string; verifier?: string; exp?: number },
): { cookieValue: string; state: string; verifier: string; challenge: string } {
  const state = overrides?.state ?? crypto.randomBytes(32).toString('base64url')
  const verifier = overrides?.verifier ?? crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  const payload: OAuthIntent = {
    userId,
    state,
    verifier,
    exp: overrides?.exp ?? now + YOUTUBE_OAUTH_TTL_MS,
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return {
    cookieValue: `${encoded}.${sign(encoded, secret())}`,
    state,
    verifier,
    challenge,
  }
}

export function verifyYouTubeOAuthIntent(
  cookieValue: string | undefined,
  now = Date.now(),
  key = secret(),
): OAuthIntent | null {
  if (!cookieValue) return null
  const dot = cookieValue.lastIndexOf('.')
  if (dot <= 0 || dot === cookieValue.length - 1) return null
  const encoded = cookieValue.slice(0, dot)
  const signature = cookieValue.slice(dot + 1)
  const expected = sign(encoded, key)
  const given = Buffer.from(signature)
  const wanted = Buffer.from(expected)
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<OAuthIntent>
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.state !== 'string' ||
      typeof parsed.verifier !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return null
    }
    return parsed as OAuthIntent
  } catch {
    return null
  }
}

export type YouTubeTokenPayload = {
  userId: string
  accessToken: string
  channelId: string
  channelTitle: string
  uploadsPlaylistId: string
  exp: number
}

function tokenKey(): Buffer {
  return crypto.createHash('sha256').update(`prod4me:youtube-token:${secret()}`).digest()
}

export function encryptYouTubeToken(payload: YouTubeTokenPayload): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(payload), 'utf8')),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
}

export function decryptYouTubeToken(
  cookieValue: string | undefined,
  now = Date.now(),
): YouTubeTokenPayload | null {
  if (!cookieValue) return null
  const parts = cookieValue.split('.')
  if (parts.length !== 3) return null
  try {
    const iv = Buffer.from(parts[0], 'base64url')
    const tag = Buffer.from(parts[1], 'base64url')
    const data = Buffer.from(parts[2], 'base64url')
    const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(), iv)
    decipher.setAuthTag(tag)
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
    const parsed = JSON.parse(plain) as Partial<YouTubeTokenPayload>
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.channelId !== 'string' ||
      typeof parsed.channelTitle !== 'string' ||
      typeof parsed.uploadsPlaylistId !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return null
    }
    return parsed as YouTubeTokenPayload
  } catch {
    return null
  }
}

export function buildYouTubeAuthUrl(input: {
  clientId: string
  redirectUri: string
  state: string
  challenge: string
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', YOUTUBE_SCOPE)
  url.searchParams.set('state', input.state)
  url.searchParams.set('code_challenge', input.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('access_type', 'online')
  url.searchParams.set('prompt', 'select_account consent')
  return url.toString()
}

export type YouTubeTokenExchange = {
  accessToken: string
  expiresIn: number
  scope: string
}

/** Exchanges the authorization code. No refresh token is requested or kept. */
export async function exchangeYouTubeCode(input: {
  code: string
  clientId: string
  clientSecret: string
  redirectUri: string
  verifier: string
  fetchImpl?: typeof fetch
}): Promise<YouTubeTokenExchange | null> {
  const fetchImpl = input.fetchImpl ?? fetch
  const response = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: input.verifier,
    }),
    cache: 'no-store',
  })
  if (!response.ok) return null
  const data = (await response.json()) as {
    access_token?: unknown
    expires_in?: unknown
    scope?: unknown
  }
  if (
    typeof data.access_token !== 'string' ||
    !data.access_token ||
    typeof data.expires_in !== 'number' ||
    !Number.isFinite(data.expires_in)
  ) {
    return null
  }
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in,
    scope: typeof data.scope === 'string' ? data.scope : '',
  }
}

export function tokenCookieMaxAgeSeconds(): number {
  return Math.floor(YOUTUBE_TOKEN_MAX_TTL_MS / 1000)
}
