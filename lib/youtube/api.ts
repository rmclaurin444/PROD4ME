import {
  checkVideoEligibility,
  eligibilityMessage,
  videoFromApi,
  type EligibilityReason,
  type YouTubeApiVideo,
  type YouTubeVideo,
} from './eligibility.ts'

export const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3'
export const YOUTUBE_TIMEOUT_MS = 15_000

export type YouTubeChannel = {
  channelId: string
  channelTitle: string
  uploadsPlaylistId: string
}

export class YouTubeApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'YouTubeApiError'
    this.status = status
  }
}

async function googleJson<T>(
  url: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(YOUTUBE_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new YouTubeApiError(`YouTube API request failed (${response.status})`, response.status)
  }
  return (await response.json()) as T
}

export async function getMyChannel(
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<YouTubeChannel | null> {
  const url = `${YOUTUBE_API_BASE}/channels?part=snippet,contentDetails&mine=true&maxResults=1`
  const data = await googleJson<{
    items?: Array<{
      id?: string
      snippet?: { title?: string }
      contentDetails?: { relatedPlaylists?: { uploads?: string } }
    }>
  }>(url, accessToken, fetchImpl)
  const item = data.items?.[0]
  const uploadsPlaylistId = item?.contentDetails?.relatedPlaylists?.uploads
  if (!item?.id || !uploadsPlaylistId) return null
  return {
    channelId: item.id,
    channelTitle: item.snippet?.title ?? 'YouTube channel',
    uploadsPlaylistId,
  }
}

export async function getVideosByIds(input: {
  accessToken: string
  videoIds: string[]
  fetchImpl?: typeof fetch
}): Promise<Map<string, YouTubeVideo>> {
  const fetchImpl = input.fetchImpl ?? fetch
  const out = new Map<string, YouTubeVideo>()
  const unique = Array.from(new Set(input.videoIds)).filter(id => /^[A-Za-z0-9_-]{11}$/.test(id))
  for (let index = 0; index < unique.length; index += 50) {
    const chunk = unique.slice(index, index + 50)
    const url = `${YOUTUBE_API_BASE}/videos?part=snippet,contentDetails,status&id=${encodeURIComponent(
      chunk.join(','),
    )}&maxResults=50`
    const data = await googleJson<{ items?: YouTubeApiVideo[] }>(url, input.accessToken, fetchImpl)
    for (const raw of data.items ?? []) {
      const video = videoFromApi(raw)
      if (video) out.set(video.videoId, video)
    }
  }
  return out
}

export type UploadsPage = {
  videos: YouTubeVideo[]
  nextPageToken: string | null
}

/**
 * Returns public, non-live, <=8 min uploads from the connected channel.
 * Shorts are detected from the /shorts/<id> redirect (not duration alone).
 */
export async function getChannelUploadsPage(input: {
  accessToken: string
  channelId: string
  uploadsPlaylistId: string
  pageToken?: string | null
  fetchImpl?: typeof fetch
  isShortImpl?: (videoId: string, fetchImpl?: typeof fetch) => Promise<boolean>
}): Promise<UploadsPage> {
  const fetchImpl = input.fetchImpl ?? fetch
  const isShortImpl = input.isShortImpl ?? isYouTubeShort
  const url = new URL(`${YOUTUBE_API_BASE}/playlistItems`)
  url.searchParams.set('part', 'contentDetails')
  url.searchParams.set('playlistId', input.uploadsPlaylistId)
  url.searchParams.set('maxResults', '50')
  if (input.pageToken) url.searchParams.set('pageToken', input.pageToken)
  const data = await googleJson<{
    items?: Array<{ contentDetails?: { videoId?: string } }>
    nextPageToken?: string
  }>(url.toString(), input.accessToken, fetchImpl)
  const videoIds = (data.items ?? [])
    .map(item => item.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id))
  if (videoIds.length === 0) {
    return { videos: [], nextPageToken: data.nextPageToken ?? null }
  }
  const videosById = await getVideosByIds({
    accessToken: input.accessToken,
    videoIds,
    fetchImpl,
  })
  const videos: YouTubeVideo[] = []
  for (const videoId of videoIds) {
    const video = videosById.get(videoId) ?? null
    // Non-duration ownership/privacy/live/length rules first.
    const base = checkVideoEligibility({
      video,
      connectedChannelId: input.channelId,
      isShort: false,
    })
    if (!base.ok) continue
    // Shorts can be up to 3 minutes; longer videos cannot be Shorts.
    const short = video!.durationSec <= 180 ? await isShortImpl(videoId, fetchImpl) : false
    const final = checkVideoEligibility({
      video,
      connectedChannelId: input.channelId,
      isShort: short,
    })
    if (final.ok) videos.push(video!)
  }
  return { videos, nextPageToken: data.nextPageToken ?? null }
}

/**
 * YouTube redirects /shorts/<id> to /watch?v=<id> for normal videos. A Short
 * stays on /shorts (HTTP 200). This is independent of video duration.
 */
export async function isYouTubeShort(
  videoId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(`https://www.youtube.com/shorts/${encodeURIComponent(videoId)}`, {
      method: 'GET',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? ''
      return !/\/watch\?/i.test(location)
    }
    return response.status === 200
  } catch {
    // No redirect signal: keep the candidate rather than rejecting a valid
    // short beat whose /shorts check could not be fetched.
    return false
  }
}

export type VerifiedImportVideo = {
  video: YouTubeVideo
  error: EligibilityReason | null
  errorMessage: string | null
}

export async function verifyImportVideos(input: {
  accessToken: string
  channelId: string
  videoIds: string[]
  fetchImpl?: typeof fetch
  isShortImpl?: (videoId: string, fetchImpl?: typeof fetch) => Promise<boolean>
}): Promise<VerifiedImportVideo[]> {
  const fetchImpl = input.fetchImpl ?? fetch
  const isShortImpl = input.isShortImpl ?? isYouTubeShort
  const videos = await getVideosByIds({
    accessToken: input.accessToken,
    videoIds: input.videoIds,
    fetchImpl,
  })
  const results: VerifiedImportVideo[] = []
  for (const videoId of input.videoIds) {
    const video = videos.get(videoId) ?? null
    const base = checkVideoEligibility({
      video,
      connectedChannelId: input.channelId,
      isShort: false,
    })
    let result = base
    if (base.ok && video && video.durationSec <= 180) {
      const short = await isShortImpl(videoId, fetchImpl)
      result = checkVideoEligibility({
        video,
        connectedChannelId: input.channelId,
        isShort: short,
      })
    }
    if (result.ok && video) {
      results.push({ video, error: null, errorMessage: null })
    } else {
      const reason: EligibilityReason = result.ok ? 'not_found' : result.reason
      results.push({
        video: video ?? {
          videoId,
          title: '',
          channelId: '',
          channelTitle: '',
          description: '',
          publishedAt: '',
          durationSec: 0,
          privacyStatus: '',
          liveBroadcastContent: 'none',
          thumbnailUrl: null,
        },
        error: reason,
        errorMessage: eligibilityMessage(reason),
      })
    }
  }
  return results
}
