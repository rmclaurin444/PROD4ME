export const MAX_YOUTUBE_DURATION_SEC = 8 * 60

export type YouTubeVideo = {
  videoId: string
  title: string
  channelId: string
  channelTitle: string
  description: string
  publishedAt: string
  durationSec: number
  privacyStatus: string
  liveBroadcastContent: string
  thumbnailUrl: string | null
}

export type YouTubeThumbnails = Record<
  string,
  { url?: string; width?: number; height?: number } | undefined
>

export type YouTubeApiVideo = {
  id?: string
  snippet?: {
    title?: string
    channelId?: string
    channelTitle?: string
    description?: string
    publishedAt?: string
    liveBroadcastContent?: string
    thumbnails?: YouTubeThumbnails
  }
  contentDetails?: {
    duration?: string
  }
  status?: {
    privacyStatus?: string
    uploadStatus?: string
  }
}

/** ISO-8601 YouTube duration (`PT4M13S`) to whole seconds. */
export function parseIsoDuration(value: string): number {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value)
  if (!match) return 0
  const days = Number(match[1] ?? 0)
  const hours = Number(match[2] ?? 0)
  const minutes = Number(match[3] ?? 0)
  const seconds = Number(match[4] ?? 0)
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds
  return Number.isFinite(total) ? Math.round(total) : 0
}

/** Pick the largest thumbnail the API returned (by pixel area). */
export function pickLargestThumbnail(thumbnails: YouTubeThumbnails | undefined): string | null {
  if (!thumbnails || typeof thumbnails !== 'object') return null
  const entries = Object.values(thumbnails).filter(
    (item): item is { url?: string; width?: number; height?: number } => Boolean(item),
  )
  let best: { url: string; area: number } | null = null
  for (const item of entries) {
    if (!item.url || !/^https?:\/\//i.test(item.url)) continue
    const area = (item.width ?? 0) * (item.height ?? 0)
    if (!best || area > best.area) best = { url: item.url, area }
  }
  return best?.url ?? null
}

export function videoFromApi(raw: YouTubeApiVideo): YouTubeVideo | null {
  const videoId = raw.id
  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null
  return {
    videoId,
    title: raw.snippet?.title ?? '',
    channelId: raw.snippet?.channelId ?? '',
    channelTitle: raw.snippet?.channelTitle ?? '',
    description: raw.snippet?.description ?? '',
    publishedAt: raw.snippet?.publishedAt ?? '',
    durationSec: parseIsoDuration(raw.contentDetails?.duration ?? ''),
    privacyStatus: raw.status?.privacyStatus ?? '',
    liveBroadcastContent: raw.snippet?.liveBroadcastContent ?? 'none',
    thumbnailUrl: pickLargestThumbnail(raw.snippet?.thumbnails),
  }
}

export type EligibilityReason =
  | 'not_found'
  | 'not_owned'
  | 'not_public'
  | 'live_or_upcoming'
  | 'too_long'
  | 'short'

export type EligibilityResult =
  | { ok: true; reason: null }
  | { ok: false; reason: EligibilityReason }

/**
 * Ownership + eligibility rules shared by the picker and the import endpoint.
 * Shorts are decided by a non-duration signal (the /shorts redirect), never by
 * duration alone — short beats are valid imports.
 */
export function checkVideoEligibility(input: {
  video: YouTubeVideo | null
  connectedChannelId: string
  isShort: boolean
}): EligibilityResult {
  const { video, connectedChannelId, isShort } = input
  if (!video) return { ok: false, reason: 'not_found' }
  if (!video.channelId || video.channelId !== connectedChannelId) {
    return { ok: false, reason: 'not_owned' }
  }
  if (video.privacyStatus !== 'public') return { ok: false, reason: 'not_public' }
  if (video.liveBroadcastContent && video.liveBroadcastContent !== 'none') {
    return { ok: false, reason: 'live_or_upcoming' }
  }
  if (video.durationSec <= 0 || video.durationSec > MAX_YOUTUBE_DURATION_SEC) {
    return { ok: false, reason: 'too_long' }
  }
  if (isShort) return { ok: false, reason: 'short' }
  return { ok: true, reason: null }
}

export function eligibilityMessage(reason: EligibilityReason): string {
  switch (reason) {
    case 'not_owned':
      return 'This video is not from your connected YouTube channel'
    case 'not_public':
      return 'Only public videos can be imported'
    case 'live_or_upcoming':
      return 'Live and upcoming streams cannot be imported'
    case 'too_long':
      return 'Videos longer than 8 minutes cannot be imported'
    case 'short':
      return 'YouTube Shorts cannot be imported'
    case 'not_found':
      return 'Video not found'
  }
}
