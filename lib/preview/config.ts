/** Shared preview settings. Kept dependency-free so client UI can import them. */
export const PREVIEW_SAMPLE_RATE = 44_100
export const PREVIEW_AAC_BITRATE = '160k'
export const PREVIEW_MIME = 'audio/mp4'
export const PREVIEW_PEAKS_BARS = 128
export const PREVIEW_PREFIX = 'previews'

/** Playback session cookie + retention. */
export const PLAYBACK_COOKIE = 'p4m_playback'
export const PLAYBACK_SESSION_DAYS = 90
export const PLAYBACK_ARTIFACT_DAYS = 30
export const PLAYBACK_VARIANT_DAYS = 90
export const DEFAULT_PREVIEW_VARIANT_COUNT = 16
export const PLAYBACK_URL_TTL_SECONDS = 600
export const PLAYBACK_RATE_LIMIT_PER_MINUTE = 60

export type PreviewStatusValue = 'PENDING' | 'READY' | 'FAILED'

/** The only URL the feed may expose for a beat; empty until a preview exists. */
export function previewAudioUrl(
  beatId: string,
  status: PreviewStatusValue,
  previewKey: string | null
): string {
  return status === 'READY' && previewKey
    ? `/api/playback/${encodeURIComponent(beatId)}`
    : ''
}
