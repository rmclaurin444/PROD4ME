/** Shared Instagram Story video settings (safe for client components). */
export const STORY_MIN_SECONDS = 1
export const STORY_MAX_SECONDS = 30
export const STORY_WIDTH = 1080
export const STORY_HEIGHT = 1920
export const STORY_FPS = 30
export const STORY_MIME = 'video/mp4'

/** Maximum clip length a user can pick for a beat (1..30 whole seconds). */
export function storyMaxSeconds(durationSec: number | null | undefined): number {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return STORY_MAX_SECONDS
  }
  return Math.max(STORY_MIN_SECONDS, Math.min(STORY_MAX_SECONDS, Math.ceil(durationSec)))
}
