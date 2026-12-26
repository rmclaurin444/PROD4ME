import type { YouTubeImportStatus, YouTubeImportView } from './types.ts'

export const MAX_IMPORT_BATCH = 25

export function routeImportSelection(selectedCount: number): 'single' | 'bulk' {
  return selectedCount === 1 ? 'single' : 'bulk'
}

export function importToBulkRowFields(record: YouTubeImportView) {
  const ready = record.status === 'READY'
  const waiting = record.status === 'FALLBACK_REQUIRED' || record.status === 'FAILED'
  return {
    playlistRef: null as string | null,
    file: null as File | null,
    audioKey: ready ? record.audioKey : null,
    artKey: ready ? record.artKey : null,
    title: record.title,
    bpm: '',
    musicalKey: '',
    tags: [] as string[],
    artworkFile: null as File | null,
    artworkPreview: record.artUrl ?? record.thumbnailUrl ?? null,
    artworkPreset: null as string | null,
    duration: ready ? record.durationSec : null,
    peaks: ready ? record.peaks : null,
    importId: record.id,
    importStatus: record.status as YouTubeImportStatus,
    status:
      ready ? ('pending' as const) : waiting ? ('fallback' as const) : ('importing' as const),
    progress: ready ? 0 : record.status === 'QUEUED' ? 25 : record.status === 'PROCESSING' ? 60 : 0,
    error: ready ? null : record.errorMessage,
  }
}

export type BeatPayloadInput = {
  title: string
  bpm: string
  musicalKey: string
  price: number
  exclusivePrice: string
  tags: string[]
  audioKey: string
  artKey: string | null
  artPreset: string | null
  peaks: number[] | null
  durationSec: number | null
  playlistId?: string | null
  importId?: string | null
}

export function buildBeatPayload(input: BeatPayloadInput) {
  return {
    title: input.title.trim(),
    bpm: input.bpm ? Number(input.bpm) : null,
    musicalKey: input.musicalKey.trim() || null,
    price: input.price,
    exclusivePrice: input.exclusivePrice.trim() === '' ? null : Number(input.exclusivePrice),
    tags: input.tags,
    audioKey: input.audioKey,
    artKey: input.artKey,
    artPreset: input.artKey ? null : input.artPreset,
    peaks: input.peaks,
    durationSec: input.durationSec,
    ...(input.playlistId ? { playlistId: input.playlistId } : {}),
    ...(input.importId ? { importId: input.importId } : {}),
  }
}
