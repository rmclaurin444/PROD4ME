import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import { getChannelUploadsPage, YouTubeApiError } from '@/lib/youtube/api'
import { getYouTubeSession } from '@/lib/youtube/session'
import { alreadyImportedVideoIds } from '@/lib/youtube/imports'
import type { YouTubePickerPage } from '@/lib/youtube/types'

export async function GET(request: Request) {
  if (!getYouTubeImportAvailability().available) {
    return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
  }
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (verified.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can import YouTube videos' }, { status: 403 })
  }
  const token = await getYouTubeSession(verified.userId)
  if (!token) {
    return NextResponse.json(
      { error: 'Connect YouTube to import videos', code: 'YOUTUBE_NOT_CONNECTED' },
      { status: 401 },
    )
  }
  const pageToken = new URL(request.url).searchParams.get('pageToken') || undefined
  if (pageToken && pageToken.length > 1024) {
    return NextResponse.json({ error: 'Invalid page token' }, { status: 400 })
  }
  try {
    const page = await getChannelUploadsPage({
      accessToken: token.accessToken,
      channelId: token.channelId,
      uploadsPlaylistId: token.uploadsPlaylistId,
      pageToken,
    })
    const already = await alreadyImportedVideoIds(
      verified.userId,
      page.videos.map(video => video.videoId),
    )
    const response: YouTubePickerPage = {
      channelTitle: token.channelTitle,
      videos: page.videos.map(video => ({
        videoId: video.videoId,
        title: video.title,
        thumbnailUrl: video.thumbnailUrl,
        durationSec: video.durationSec,
        publishedAt: video.publishedAt,
        alreadyImported: already.has(video.videoId),
      })),
      nextPageToken: page.nextPageToken,
    }
    return NextResponse.json(response)
  } catch (error) {
    if (error instanceof YouTubeApiError) {
      console.error('YouTube videos list failed:', error.status)
      return NextResponse.json(
        {
          error:
            error.status === 401
              ? 'YouTube connection expired — connect again'
              : 'Could not load YouTube videos',
          code: error.status === 401 ? 'YOUTUBE_NOT_CONNECTED' : 'YOUTUBE_API_ERROR',
        },
        { status: error.status === 401 ? 401 : 502 },
      )
    }
    console.error('YouTube videos list failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Could not load YouTube videos' }, { status: 502 })
  }
}
