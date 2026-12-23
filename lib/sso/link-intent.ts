import crypto from 'node:crypto'

/**
 * Signed, short-lived cookie proving that the current browser session started
 * a Google account-link flow. Tied to the user id and expires quickly; cleared
 * by the link callback route.
 */
export const GOOGLE_LINK_COOKIE = 'p4m_google_link'
export const GOOGLE_LINK_TTL_MS = 10 * 60 * 1000

type LinkIntent = {
  userId: string
  state: string
  verifier: string
  exp: number
}

function secret(): string {
  const value = process.env.AUTH_SECRET
  if (!value) throw new Error('AUTH_SECRET is not set')
  return value
}

function sign(payload: string, key = secret()): string {
  return crypto.createHmac('sha256', key).update(payload).digest('base64url')
}

export function createGoogleLinkIntent(
  userId: string,
  now = Date.now(),
  overrides?: { state?: string; verifier?: string; exp?: number },
): { cookieValue: string; state: string; verifier: string; challenge: string } {
  const state = overrides?.state ?? crypto.randomBytes(32).toString('base64url')
  const verifier = overrides?.verifier ?? crypto.randomBytes(32).toString('base64url')
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url')
  const payload: LinkIntent = {
    userId,
    state,
    verifier,
    exp: overrides?.exp ?? now + GOOGLE_LINK_TTL_MS,
  }
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return { cookieValue: `${encoded}.${sign(encoded)}`, state, verifier, challenge }
}

export function verifyGoogleLinkIntent(
  cookieValue: string | undefined,
  now = Date.now(),
  key = secret(),
): LinkIntent | null {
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
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<LinkIntent>
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.state !== 'string' ||
      typeof parsed.verifier !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return null
    }
    return parsed as LinkIntent
  } catch {
    return null
  }
}

/** Constant-time comparison for OAuth state values. */
export function statesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}
