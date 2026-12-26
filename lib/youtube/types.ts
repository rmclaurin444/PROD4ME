export type YouTubeImportStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'READY'
  | 'FALLBACK_REQUIRED'
  | 'FAILED'
  | 'EXPIRED'

export type YouTubeImportView = {
  id: string
  youtubeVideoId: string
  title: string
  status: YouTubeImportStatus
  errorCode: string | null
  errorMessage: string | null
  audioKey: string | null
  artKey: string | null
  artUrl: string | null
  thumbnailUrl: string | null
  peaks: number[] | null
  durationSec: number | null
  rightsConfirmedAt: string
  expiresAt: string
  beatId: string | null
  createdAt: string
}

export type YouTubePickerVideo = {
  videoId: string
  title: string
  thumbnailUrl: string | null
  durationSec: number
  publishedAt: string
  alreadyImported: boolean
}

export type YouTubePickerPage = {
  channelTitle: string
  videos: YouTubePickerVideo[]
  nextPageToken: string | null
}
