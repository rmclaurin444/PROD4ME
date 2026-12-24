/** Shared preview limits. Kept dependency-free so client UI can import them. */
export const PREVIEW_MAX_SECONDS = 60
export const PREVIEW_START_MAX_SECONDS = 60 * 60
export const PREVIEW_FADE_SECONDS = 0.2
export const PREVIEW_SAMPLE_RATE = 44_100
export const PREVIEW_AAC_BITRATE = '128k'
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

/** Accept only whole seconds from 0..1h. Anything else falls back to 0. */
export function normalizePreviewStart(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(PREVIEW_START_MAX_SECONDS, Math.max(0, Math.floor(n)))
}

/** Strict validation for API inputs: undefined/absent is allowed by caller. */
export function isValidPreviewStart(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= PREVIEW_START_MAX_SECONDS
  )
}
