export const MAX_YOUTUBE_BATCH = 25
export const MAX_YOUTUBE_DAILY_IMPORTS = 50
export const MAX_IMPORT_SOURCE_BYTES = 250 * 1024 * 1024
export const YOUTUBE_IMPORT_TTL_MS = 24 * 60 * 60 * 1000
export const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

export type ImportBatchValidation =
  | { ok: true; videoIds: string[] }
  | { ok: false; error: string }

export function validateImportBatch(videoIds: unknown): ImportBatchValidation {
  if (!Array.isArray(videoIds)) {
    return { ok: false, error: 'videoIds must be an array of YouTube video IDs' }
  }
  if (videoIds.length === 0) {
    return { ok: false, error: 'Select at least one video' }
  }
  if (videoIds.length > MAX_YOUTUBE_BATCH) {
    return { ok: false, error: `You can import at most ${MAX_YOUTUBE_BATCH} videos per batch` }
  }
  const cleaned: string[] = []
  for (const value of videoIds) {
    if (typeof value !== 'string' || !YOUTUBE_VIDEO_ID_RE.test(value)) {
      return { ok: false, error: 'videoIds must contain only YouTube video IDs, not URLs' }
    }
    if (cleaned.includes(value)) {
      return { ok: false, error: 'Duplicate video IDs are not allowed' }
    }
    cleaned.push(value)
  }
  return { ok: true, videoIds: cleaned }
}

export function batchLimitWithExistingRows(existingBulkRows: number, selected: number): string | null {
  if (existingBulkRows + selected > MAX_YOUTUBE_BATCH) {
    const remaining = Math.max(0, MAX_YOUTUBE_BATCH - existingBulkRows)
    return `Only ${remaining} slot${remaining === 1 ? '' : 's'} left in this bulk batch (max ${MAX_YOUTUBE_BATCH})`
  }
  return null
}

export function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export function dailyLimitError(importedToday: number, adding: number): string | null {
  if (importedToday + adding > MAX_YOUTUBE_DAILY_IMPORTS) {
    return `Daily import limit reached (${MAX_YOUTUBE_DAILY_IMPORTS} per day). Try again tomorrow.`
  }
  return null
}
