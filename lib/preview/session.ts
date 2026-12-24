import { createHash, createHmac, randomBytes } from 'node:crypto'
import type { PlaybackSession } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { clientIp } from '../rate-limit.ts'
import { PLAYBACK_COOKIE, PLAYBACK_SESSION_DAYS } from './config.ts'

export function hashPlaybackToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function logSalt(): string {
  return (
    process.env.PLAYBACK_LOG_SALT?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    'prod4me-dev-playback-log-salt'
  )
}

/** Keyed hash for IP / user-agent: never store raw network identifiers. */
export function hashPlaybackPii(value: string | null | undefined): string | null {
  const clean = value?.trim()
  if (!clean) return null
  return createHmac('sha256', logSalt()).update(clean).digest('hex')
}

export type ResolvedPlaybackSession = {
  session: PlaybackSession
  /** Present only when a new cookie must be set on the response. */
  cookieToken: string | null
}

/**
 * Resolve the HttpOnly playback cookie to a PlaybackSession, or create a new
 * anonymous/account-linked one. A signed-in account gets a session bound to
 * its userId; switching accounts rotates the playback identity instead of
 * mixing two people's leak trails.
 */
export async function resolvePlaybackSession(
  request: Request,
  userId: string | null
): Promise<ResolvedPlaybackSession> {
  const rawUserId = userId?.trim()
  userId = rawUserId ? rawUserId : null
  const now = new Date()
  const existingToken = readCookie(request.headers.get('cookie'), PLAYBACK_COOKIE)
  if (existingToken) {
    const existing = await prisma.playbackSession.findUnique({
      where: { tokenHash: hashPlaybackToken(existingToken) },
    })
    if (
      existing &&
      !existing.revokedAt &&
      existing.expiresAt > now &&
      (!userId || !existing.userId || existing.userId === userId)
    ) {
      const data: { userId?: string; lastSeenAt?: Date } = {}
      if (userId && !existing.userId) data.userId = userId
      if (now.getTime() - existing.lastSeenAt.getTime() > 60 * 60 * 1000) {
        data.lastSeenAt = now
      }
      if (Object.keys(data).length > 0) {
        const updated = await prisma.playbackSession.update({
          where: { id: existing.id },
          data,
        })
        return { session: updated, cookieToken: null }
      }
      return { session: existing, cookieToken: null }
    }
  }

  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(now.getTime() + PLAYBACK_SESSION_DAYS * 24 * 60 * 60 * 1000)
  const session = await prisma.playbackSession.create({
    data: {
      tokenHash: hashPlaybackToken(token),
      watermarkId: randomBytes(16).toString('hex'),
      userId,
      ipHash: hashPlaybackPii(clientIp(request)),
      userAgentHash: hashPlaybackPii(request.headers.get('user-agent')),
      expiresAt,
      lastSeenAt: now,
    },
  })
  return { session, cookieToken: token }
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) {
      const raw = part.slice(eq + 1).trim()
      try {
        return decodeURIComponent(raw) || null
      } catch {
        return null
      }
    }
  }
  return null
}
