import { getYouTubeCredentials } from './oauth.ts'

export type YouTubeImportClient = 'web' | 'app'

export type YouTubeImportAvailability = {
  available: boolean
  reason: 'disabled' | 'client_disabled' | 'not_configured' | null
}

/**
 * Shared runtime availability check for the web upload UI, every YouTube
 * route, and the future App Store client. A non-"1" YOUTUBE_IMPORT_ENABLED
 * turns the feature off everywhere. The separate app flag lets us disable
 * only the future client without changing the server APIs.
 */
export function getYouTubeImportAvailability(
  client: YouTubeImportClient = 'web',
): YouTubeImportAvailability {
  if (process.env.YOUTUBE_IMPORT_ENABLED !== '1') {
    return { available: false, reason: 'disabled' }
  }
  if (client === 'app' && process.env.YOUTUBE_IMPORT_APP_DISABLED === '1') {
    return { available: false, reason: 'client_disabled' }
  }
  if (!getYouTubeCredentials()) {
    return { available: false, reason: 'not_configured' }
  }
  return { available: true, reason: null }
}

export function isYouTubeImportAvailable(client: YouTubeImportClient = 'web'): boolean {
  return getYouTubeImportAvailability(client).available
}
