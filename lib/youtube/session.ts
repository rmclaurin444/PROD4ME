import { cookies } from 'next/headers'
import { decryptYouTubeToken, YOUTUBE_TOKEN_COOKIE, type YouTubeTokenPayload } from './oauth.ts'

export async function getYouTubeSession(userId: string): Promise<YouTubeTokenPayload | null> {
  const cookieStore = await cookies()
  const payload = decryptYouTubeToken(cookieStore.get(YOUTUBE_TOKEN_COOKIE)?.value)
  if (!payload || payload.userId !== userId) return null
  return payload
}
