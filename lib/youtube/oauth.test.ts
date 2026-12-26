import crypto from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  YOUTUBE_SCOPE,
  buildYouTubeAuthUrl,
  createYouTubeOAuthIntent,
  decryptYouTubeToken,
  encryptYouTubeToken,
  exchangeYouTubeCode,
  getYouTubeCredentials,
  verifyYouTubeOAuthIntent,
} from './oauth'

const saved: Record<string, string | undefined> = {}
const KEYS = ['AUTH_SECRET', 'YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'APP_URL']

beforeEach(() => {
  for (const key of KEYS) saved[key] = process.env[key]
  process.env.AUTH_SECRET = 'test-auth-secret-for-youtube'
  process.env.YOUTUBE_CLIENT_ID = 'yt-client-id.apps.googleusercontent.com'
  process.env.YOUTUBE_CLIENT_SECRET = 'GOCS-test-secret'
  process.env.APP_URL = 'https://prod4me.test'
})

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key]
    else process.env[key] = saved[key]
  }
  vi.restoreAllMocks()
})

describe('YouTube OAuth state and PKCE', () => {
  it('creates a signed state intent with an S256 challenge', () => {
    const intent = createYouTubeOAuthIntent('producer-1', 1_000)
    const expected = crypto.createHash('sha256').update(intent.verifier).digest('base64url')
    expect(intent.challenge).toBe(expected)
    const verified = verifyYouTubeOAuthIntent(intent.cookieValue, 1_000)
    expect(verified).toMatchObject({ userId: 'producer-1', state: intent.state, verifier: intent.verifier })
  })

  it('rejects tampered, expired and malformed state cookies', () => {
    const intent = createYouTubeOAuthIntent('producer-1', 1_000)
    expect(verifyYouTubeOAuthIntent(`${intent.cookieValue}x`, 1_000)).toBeNull()
    expect(verifyYouTubeOAuthIntent(intent.cookieValue, 1_000 + 10 * 60 * 1000 + 1)).toBeNull()
    expect(verifyYouTubeOAuthIntent('bad', 1_000)).toBeNull()
    expect(verifyYouTubeOAuthIntent(undefined, 1_000)).toBeNull()
  })

  it('builds an authorization URL requesting only readonly and no refresh token', () => {
    const url = new URL(
      buildYouTubeAuthUrl({
        clientId: 'client',
        redirectUri: 'https://prod4me.test/api/youtube/oauth/callback',
        state: 'state-1',
        challenge: 'challenge-1',
      }),
    )
    expect(url.searchParams.get('scope')).toBe(YOUTUBE_SCOPE)
    expect(url.searchParams.get('access_type')).toBe('online')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toBe('state-1')
    expect(url.searchParams.get('refresh_token')).toBeNull()
  })

  it('reads only the separate YouTube credentials', () => {
    expect(getYouTubeCredentials()).toEqual({
      clientId: 'yt-client-id.apps.googleusercontent.com',
      clientSecret: 'GOCS-test-secret',
    })
    delete process.env.YOUTUBE_CLIENT_SECRET
    expect(getYouTubeCredentials()).toBeNull()
  })
})

describe('YouTube token exchange and encrypted cookie', () => {
  it('does not request or keep a refresh token', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'ya29-access-token',
          expires_in: 3600,
          scope: `openid ${YOUTUBE_SCOPE}`,
          refresh_token: 'should-be-ignored',
        }),
        { status: 200 },
      ),
    )
    const result = await exchangeYouTubeCode({
      code: 'code-1',
      clientId: 'client',
      clientSecret: 'secret',
      redirectUri: 'https://prod4me.test/api/youtube/oauth/callback',
      verifier: 'verifier-1',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({ accessToken: 'ya29-access-token', expiresIn: 3600, scope: `openid ${YOUTUBE_SCOPE}` })
    const [, init] = fetchImpl.mock.calls[0]
    const body = init.body as URLSearchParams
    expect(body.get('grant_type')).toBe('authorization_code')
    expect(body.get('code_verifier')).toBe('verifier-1')
    expect(body.get('refresh_token')).toBeNull()
    expect(JSON.stringify(result)).not.toContain('refresh_token')
  })

  it('encrypts the access token in an httpOnly-cookie value and rejects tampering/expiry', () => {
    const payload = {
      userId: 'producer-1',
      accessToken: 'ya29-super-secret-token',
      channelId: 'UC123',
      channelTitle: 'My Channel',
      uploadsPlaylistId: 'UU123',
      exp: 5_000,
    }
    const cookie = encryptYouTubeToken(payload)
    expect(cookie).not.toContain('ya29-super-secret-token')
    expect(decryptYouTubeToken(cookie, 4_000)).toEqual(payload)
    const parts = cookie.split('.')
    parts[1] = `${parts[1][0] === 'A' ? 'B' : 'A'}${parts[1].slice(1)}`
    expect(decryptYouTubeToken(parts.join('.'), 4_000)).toBeNull()
    expect(decryptYouTubeToken(cookie, 5_001)).toBeNull()
    expect(decryptYouTubeToken('bad', 4_000)).toBeNull()
  })
})
