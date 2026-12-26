'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ImagePlus, Loader2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TagInput } from '@/components/app/tag-input'
import { ARTWORK_PRESETS, ArtworkSlot } from '@/components/app/artwork-slot'
import { useDialogFocus } from '@/components/app/use-dialog-focus'
import { validateExclusivePrice } from '@/components/app/upload'
import { EarningsPreview, useProducerFees, priceTooLowMessage } from '@/components/app/fees'
import { PayoutsRequiredNotice, usePayouts } from '@/components/app/payouts'
import { readAudioDuration, uploadWithProgress, computePeaks } from '@/lib/upload-client'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { MAX_BEATS_PER_PLAYLIST } from '@/lib/playlist-limits'

const AUDIO_MAX = 100 * 1024 * 1024
const ARTWORK_MAX = 25 * 1024 * 1024
const MAX_FILES = 25

const AUDIO_EXT = new Set(['mp3', 'wav'])

async function presign(kind: 'audio' | 'artwork', file: File) {
  const res = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, contentType: file.type, size: file.size }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not prepare upload')
  return data as { uploadUrl: string; key: string }
}

type PlaylistOption = {
  id: string
  title: string
  artUrl: string | null
  artPreset: string | null
  beatCount: number
  isFull: boolean
}

type PlaylistDraft = {
  id: string
  title: string
  description: string
  artworkFile: File | null
  artworkPreview: string | null
  artworkPreset: string | null
}

type DraftDialog = {
  draftId: string | null
  targetRowId: string | null
  title: string
  description: string
  artworkFile: File | null
  artworkPreview: string | null
  artworkPreset: string | null
}

type BulkRow = {
  id: string
  playlistRef: string | null
  file: File
  title: string
  bpm: string
  musicalKey: string
  tags: string[]
  price: number
  exclusivePrice: string
  artworkFile: File | null
  artworkPreview: string | null
  artworkPreset: string | null
  duration: number | null
  peaks: number[] | null
  status: 'pending' | 'uploading' | 'done' | 'error'
  progress: number
  error: string | null
  beatId?: string
}

let bulkIdSeq = 0
function nextBulkId(prefix: string): string {
  bulkIdSeq += 1
  return `${prefix}-${bulkIdSeq}`
}

function titleFromFile(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || name
}

/** Row validation — publish is blocked until every row passes. */
function rowError(row: BulkRow, minPaidPriceCents: number): string {
  if (!row.title.trim()) return 'Title is required'
  if (typeof row.price !== 'number' || row.price < 0 || row.price > MAX_PRICE_DOLLARS) {
    return `Price must be 0–${MAX_PRICE_DOLLARS}`
  }
  // Prompt 19: free ($0) stays allowed; anything paid must meet the minimum
  if (row.price > 0 && row.price * 100 < minPaidPriceCents) return priceTooLowMessage(minPaidPriceCents)
  const exclusiveError = validateExclusivePrice(row.exclusivePrice, row.price, minPaidPriceCents)
  if (exclusiveError) return exclusiveError
  return ''
}

export function BulkUploadView({ onPublished }: { onPublished?: () => void } = {}) {
  const [rows, setRows] = useState<BulkRow[]>([])
  const [fileErrors, setFileErrors] = useState<string[]>([])

  const [playlistOptions, setPlaylistOptions] = useState<PlaylistOption[]>([])
  const [playlistOptionsLoading, setPlaylistOptionsLoading] = useState(true)
  const [playlistOptionsError, setPlaylistOptionsError] = useState('')
  const [drafts, setDrafts] = useState<PlaylistDraft[]>([])
  const [sharedPlaylistRef, setSharedPlaylistRef] = useState('')
  const [draftDialog, setDraftDialog] = useState<DraftDialog | null>(null)
  const [draftDialogError, setDraftDialogError] = useState('')
  const createdPlaylistIdsRef = useRef<Record<string, string>>({})
  const [createdDraftIds, setCreatedDraftIds] = useState<Record<string, string>>({})

  const [pricingMode, setPricingMode] = useState<'same' | 'individual'>('same')
  const [sharedPrice, setSharedPrice] = useState(35)
  const [sharedExclusive, setSharedExclusive] = useState('')
  const [sharedTags, setSharedTags] = useState<string[]>([])

  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState('')
  const [publishDone, setPublishDone] = useState(false)

  // Prompt 19: live fee + minimum paid price for the earnings previews
  const fees = useProducerFees()

  useEffect(() => {
    let cancelled = false
    fetch('/api/playlists/options')
      .then(async res => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not load playlists')
        if (!cancelled) setPlaylistOptions(data.playlists ?? [])
      })
      .catch(err => {
        if (!cancelled) {
          setPlaylistOptionsError(err instanceof Error ? err.message : 'Could not load playlists')
        }
      })
      .finally(() => {
        if (!cancelled) setPlaylistOptionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const draftById = (id: string) => drafts.find(draft => draft.id === id)
  const playlistTitleForRef = (ref: string | null): string => {
    if (!ref) return 'No playlist'
    const draft = draftById(ref)
    if (draft) return draft.title.trim() || 'Untitled playlist'
    return playlistOptions.find(option => option.id === ref)?.title ?? 'Playlist'
  }

  const playlistCoverForRef = (ref: string | null): { url: string | null; presetCss: string | null } | null => {
    if (!ref) return null
    if (ref.startsWith('draft-')) {
      const draft = draftById(ref)
      if (!draft) return null
      if (draft.artworkPreview) return { url: draft.artworkPreview, presetCss: null }
      const preset = ARTWORK_PRESETS.find(item => item.id === draft.artworkPreset)
      return preset ? { url: null, presetCss: preset.css } : null
    }
    const option = playlistOptions.find(item => item.id === ref)
    if (option?.artUrl) return { url: option.artUrl, presetCss: null }
    const preset = ARTWORK_PRESETS.find(item => item.id === option?.artPreset)
    return preset ? { url: null, presetCss: preset.css } : null
  }

  /** Slots used in this batch: existing playlists start at their loaded count. */
  const usedSlots = (ref: string) => {
    const rowsWithRef = rows.filter(row => row.playlistRef === ref).length
    if (ref.startsWith('draft-')) return rowsWithRef
    const option = playlistOptions.find(item => item.id === ref)
    return (option?.beatCount ?? MAX_BEATS_PER_PLAYLIST) + rowsWithRef
  }

  const canAssignRow = (rowId: string, ref: string | null): boolean => {
    if (!ref) return true
    const row = rows.find(item => item.id === rowId)
    const withoutRow = usedSlots(ref) - (row?.playlistRef === ref ? 1 : 0)
    return withoutRow < MAX_BEATS_PER_PLAYLIST
  }

  const assignRowPlaylist = (rowId: string, ref: string | null) => {
    setPublishError('')
    if (!canAssignRow(rowId, ref)) {
      setPublishError(`“${playlistTitleForRef(ref)}” is full (${MAX_BEATS_PER_PLAYLIST} beats).`)
      return
    }
    updateRow(rowId, { playlistRef: ref })
  }

  const openNewDraftDialog = (targetRowId: string | null) => {
    setDraftDialogError('')
    setDraftDialog({
      draftId: null,
      targetRowId,
      title: '',
      description: '',
      artworkFile: null,
      artworkPreview: null,
      artworkPreset: 'acid',
    })
  }

  const openEditDraftDialog = (draft: PlaylistDraft) => {
    if (createdDraftIds[draft.id]) return
    setDraftDialogError('')
    setDraftDialog({
      draftId: draft.id,
      targetRowId: null,
      title: draft.title,
      description: draft.description,
      artworkFile: draft.artworkFile,
      artworkPreview: draft.artworkPreview,
      artworkPreset: draft.artworkPreset,
    })
  }

  const saveDraftDialog = () => {
    if (!draftDialog) return
    const title = draftDialog.title.trim()
    if (!title) {
      setDraftDialogError('Playlist title is required')
      return
    }
    if (title.length > 80) {
      setDraftDialogError('Playlist title is too long (max 80 characters)')
      return
    }
    if (draftDialog.description.trim().length > 280) {
      setDraftDialogError('Description is too long (max 280 characters)')
      return
    }
    if (draftDialog.draftId) {
      setDrafts(prev =>
        prev.map(draft =>
          draft.id === draftDialog.draftId
            ? {
                ...draft,
                title,
                description: draftDialog.description.trim(),
                artworkFile: draftDialog.artworkFile,
                artworkPreview: draftDialog.artworkPreview,
                artworkPreset: draftDialog.artworkPreset,
              }
            : draft,
        ),
      )
    } else {
      const draftId = nextBulkId('draft')
      setDrafts(prev => [
        ...prev,
        {
          id: draftId,
          title,
          description: draftDialog.description.trim(),
          artworkFile: draftDialog.artworkFile,
          artworkPreview: draftDialog.artworkPreview,
          artworkPreset: draftDialog.artworkPreset,
        },
      ])
      if (draftDialog.targetRowId) {
        assignRowPlaylist(draftDialog.targetRowId, draftId)
      } else {
        setSharedPlaylistRef(draftId)
      }
    }
    setPublishError('')
    setDraftDialog(null)
    setDraftDialogError('')
  }

  const deleteDraft = (draftId: string) => {
    if (createdDraftIds[draftId]) return
    setDrafts(prev => prev.filter(draft => draft.id !== draftId))
    setRows(prev => prev.map(row => (row.playlistRef === draftId ? { ...row, playlistRef: null } : row)))
    if (sharedPlaylistRef === draftId) setSharedPlaylistRef('')
  }

  const applyPlaylistToAll = () => {
    setPublishError('')
    if (!sharedPlaylistRef) {
      setPublishError('Choose a playlist to apply to all rows.')
      return
    }
    const activeRows = rows.filter(row => row.status !== 'done')
    if (activeRows.length === 0) return
    if (sharedPlaylistRef === '__none__') {
      setRows(prev => prev.map(row => (row.status === 'done' ? row : { ...row, playlistRef: null })))
      return
    }
    const alreadyUsing = activeRows.filter(row => row.playlistRef === sharedPlaylistRef).length
    const usedWithoutTargets = usedSlots(sharedPlaylistRef) - alreadyUsing
    const available = MAX_BEATS_PER_PLAYLIST - usedWithoutTargets
    if (activeRows.length > available) {
      setPublishError(
        `“${playlistTitleForRef(sharedPlaylistRef)}” has only ${Math.max(0, available)} slot${available === 1 ? '' : 's'} left.`,
      )
      return
    }
    setRows(prev =>
      prev.map(row => (row.status === 'done' ? row : { ...row, playlistRef: sharedPlaylistRef })),
    )
  }

  const busy = publishing
  const allValid = rows.length > 0 && rows.every(row => rowError(row, fees.minPaidPriceCents) === '')

  // Prompt 17: paid beats need active payouts (the server checks too)
  const payouts = usePayouts()
  const anyPaid =
    pricingMode === 'same'
      ? sharedPrice > 0 || sharedExclusive.trim() !== ''
      : rows.some(row => row.status !== 'done' && (row.price > 0 || row.exclusivePrice.trim() !== ''))
  const paidBlocked = payouts.info !== null && payouts.info.status !== 'ACTIVE' && anyPaid

  const updateRow = (id: string, patch: Partial<BulkRow>) =>
    setRows(prev => prev.map(row => (row.id === id ? { ...row, ...patch } : row)))

  const addFiles = (files: FileList | File[]) => {
    const errors: string[] = []
    const accepted: BulkRow[] = []
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
      if (!AUDIO_EXT.has(ext) && !file.type.startsWith('audio/')) {
        errors.push(`“${file.name}” isn’t an audio file (MP3, WAV, AIFF or FLAC).`)
        continue
      }
      if (file.size > AUDIO_MAX) {
        errors.push(`“${file.name}” is larger than 250MB.`)
        continue
      }
      if (rows.length + accepted.length >= MAX_FILES) {
        errors.push(`“${file.name}” skipped — max ${MAX_FILES} files per batch.`)
        continue
      }
      accepted.push({
        id: nextBulkId('row'),
        file,
        playlistRef: null,
        title: titleFromFile(file.name),
        bpm: '',
        musicalKey: '',
        tags: [],
        price: sharedPrice,
        exclusivePrice: sharedExclusive,
        artworkFile: null,
        artworkPreview: null,
        artworkPreset: null, // no own artwork → the playlist's artwork is used
        duration: null,
        peaks: null,
        status: 'pending',
        progress: 0,
        error: null,
      })
    }
    setFileErrors(errors)
    setRows(prev => [...prev, ...accepted])
    // duration + peaks per file, same as the single-upload pipeline
    for (const row of accepted) {
      void Promise.all([readAudioDuration(row.file), computePeaks(row.file)]).then(
        ([duration, peaks]) => updateRow(row.id, { duration, peaks })
      )
    }
  }

  const removeRow = (id: string) => setRows(prev => prev.filter(row => row.id !== id))

  const moveRow = (id: string, direction: -1 | 1) =>
    setRows(prev => {
      const index = prev.findIndex(row => row.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= prev.length) return prev
      const next = [...prev]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })

  /** same → individual: prefill every row with the shared prices */
  const switchPricingMode = (mode: 'same' | 'individual') => {
    setPricingMode(mode)
    if (mode === 'individual') {
      setRows(prev =>
        prev.map(row =>
          row.status === 'done'
            ? row
            : { ...row, price: sharedPrice, exclusivePrice: sharedExclusive }
        )
      )
    }
  }

  const applySharedTags = () => {
    setRows(prev => prev.map(row => (row.status === 'done' ? row : { ...row, tags: [...sharedTags] })))
  }

  const applyPlaylistArtworkToAll = () => {
    setRows(prev =>
      prev.map(row => (row.status === 'done' ? row : { ...row, artworkFile: null, artworkPreview: null, artworkPreset: null }))
    )
  }

  const handleRowArtwork = (rowId: string, file: File) => {
    if (file.size > ARTWORK_MAX) {
      updateRow(rowId, { error: 'Artwork is larger than 20MB' })
      return
    }
    updateRow(rowId, {
      artworkFile: file,
      artworkPreview: URL.createObjectURL(file),
      artworkPreset: null,
      error: null,
    })
  }

  const setRowArtworkPreset = (rowId: string, presetId: string) => {
    updateRow(rowId, { artworkFile: null, artworkPreview: null, artworkPreset: presetId })
  }

  const clearRowArtwork = (rowId: string) => {
    updateRow(rowId, { artworkFile: null, artworkPreview: null, artworkPreset: null })
  }

  async function uploadRowArtwork(row: BulkRow): Promise<string | null> {
    if (!row.artworkFile) return null
    const { uploadUrl, key } = await presign('artwork', row.artworkFile)
    await uploadWithProgress(uploadUrl, row.artworkFile, () => {})
    return key
  }

  async function publishRow(row: BulkRow, playlistId: string | null) {
    updateRow(row.id, { status: 'uploading', progress: 0, error: null })

    const artKey = await uploadRowArtwork(row)
    updateRow(row.id, { progress: 10 })

    const audio = await presign('audio', row.file)
    await uploadWithProgress(audio.uploadUrl, row.file, progress => {
      // 10% artwork + 80% audio + 10% save
      updateRow(row.id, { progress: 10 + Math.round(progress * 0.8) })
    })

    const res = await fetch('/api/beats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: row.title.trim(),
        bpm: row.bpm ? Number(row.bpm) : null,
        musicalKey: row.musicalKey.trim() || null,
        price: row.price,
        exclusivePrice: row.exclusivePrice.trim() === '' ? null : Number(row.exclusivePrice),
        tags: row.tags,
        audioKey: audio.key,
        artKey,
        artPreset: artKey ? null : row.artworkPreset,
        peaks: row.peaks,
        durationSec: row.duration,
        ...(playlistId ? { playlistId } : {}),
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error ?? 'Could not save beat')

    updateRow(row.id, { status: 'done', progress: 100, beatId: data.beat?.id })
  }

  async function ensureDraftPlaylist(draftId: string): Promise<string> {
    const existingId = createdPlaylistIdsRef.current[draftId]
    if (existingId) return existingId
    const draft = drafts.find(item => item.id === draftId)
    if (!draft) throw new Error('Playlist draft is missing')
    const title = draft.title.trim()
    if (!title) throw new Error('Playlist title is required')

    let artKey: string | null = null
    if (draft.artworkFile) {
      const { uploadUrl, key } = await presign('artwork', draft.artworkFile)
      await uploadWithProgress(uploadUrl, draft.artworkFile, () => {})
      artKey = key
    }
    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        description: draft.description.trim() || null,
        artKey,
        artPreset: artKey ? null : draft.artworkPreset,
      }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error ?? 'Could not create playlist')
    const playlistId = data.playlist.id as string
    createdPlaylistIdsRef.current[draftId] = playlistId
    setCreatedDraftIds(prev => ({ ...prev, [draftId]: playlistId }))
    return playlistId
  }

  async function publish(failedOnly = false) {
    setPublishError('')
    const queue = rows.filter(row =>
      failedOnly ? row.status === 'error' : row.status !== 'done'
    )
    if (rows.some(row => rowError(row, fees.minPaidPriceCents) !== '')) {
      setPublishError('Fix the highlighted rows before publishing')
      return
    }
    if (queue.length === 0) return

    setPublishing(true)
    try {
      const draftErrors: Record<string, string> = {}
      const usedDraftIds = Array.from(
        new Set(
          queue
            .map(row => row.playlistRef)
            .filter((ref): ref is string => Boolean(ref && ref.startsWith('draft-'))),
        ),
      )
      for (const draftId of usedDraftIds) {
        try {
          await ensureDraftPlaylist(draftId)
        } catch (err) {
          draftErrors[draftId] = err instanceof Error ? err.message : 'Could not create playlist'
        }
      }

      let hadFailure = Object.keys(draftErrors).length > 0
      for (const row of queue) {
        const ref = row.playlistRef
        let playlistId: string | null = null
        if (ref) {
          if (ref.startsWith('draft-')) {
            const draftError = draftErrors[ref]
            if (draftError) {
              updateRow(row.id, { status: 'error', error: draftError })
              hadFailure = true
              continue
            }
            playlistId = createdPlaylistIdsRef.current[ref] ?? null
            if (!playlistId) {
              updateRow(row.id, { status: 'error', error: 'Could not create playlist' })
              hadFailure = true
              continue
            }
          } else {
            playlistId = ref
          }
        }
        try {
          await publishRow(row, playlistId)
        } catch (err) {
          hadFailure = true
          updateRow(row.id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Upload failed',
          })
        }
      }

      onPublished?.()
      if (!hadFailure) setPublishDone(true)
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Publish failed')
    } finally {
      setPublishing(false)
    }
  }

  const failedCount = rows.filter(row => row.status === 'error').length
  const doneCount = rows.filter(row => row.status === 'done').length

  if (publishDone) {
    const doneRows = rows.filter(row => row.status === 'done')
    const groups = new Map<string, number>()
    for (const row of doneRows) {
      const label = row.playlistRef ? playlistTitleForRef(row.playlistRef) : 'No playlist'
      groups.set(label, (groups.get(label) ?? 0) + 1)
    }
    return (
      <div className="mt-6 rounded-3xl border border-success/30 bg-success/10 p-8 text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-brand text-brand-foreground">
          <Check size={28} />
        </div>
        <h2 className="mt-5 text-2xl font-black">Beats published</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {doneCount} beat{doneCount === 1 ? '' : 's'} published and live in the feed.
        </p>
        {groups.size > 0 && (
          <p className="mt-2 text-sm font-semibold text-foreground">
            {Array.from(groups.entries())
              .map(([label, count]) => `${count} to ${label}`)
              .join(' · ')}
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          You can move any beat to a playlist later from Edit beat.
        </p>
      </div>
    )
  }

  return (
    <div className="mt-6 flex min-w-0 max-w-full flex-col gap-6">
      {playlistOptionsError && (
        <p className="rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-xs font-semibold text-error">
          {playlistOptionsError}
        </p>
      )}

      {/* ---- files ---- */}
      <div>
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-muted-foreground">
            Files · {rows.length}/{MAX_FILES}
          </p>
          {rows.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {doneCount} uploaded{failedCount > 0 ? ` · ${failedCount} failed` : ''}
            </span>
          )}
        </div>
        <div
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault()
            if (!busy && e.dataTransfer.files?.length) addFiles(e.dataTransfer.files)
          }}
          className={`relative mt-2 grid place-items-center rounded-2xl border border-dashed p-8 transition focus-within:ring-2 focus-within:ring-brand ${
            'border-border bg-surface hover:border-brand/50'
          }`}
        >
          <input
            type="file"
            multiple
            accept="audio/mpeg,audio/wav,audio/x-wav"
            aria-label={`Upload audio files (up to ${MAX_FILES})`}
            disabled={busy}
            className="absolute inset-0 z-[1] size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            onChange={e => {
              if (e.target.files?.length) addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <div className="pointer-events-none text-center">
            <Upload className="mx-auto mb-2 text-brand" size={24} />
            <p className="text-sm font-bold">Drop audio files here</p>
            <p className="mt-1 text-xs text-muted-foreground">
              MP3, WAV, AIFF or FLAC · max 250MB each · up to {MAX_FILES} files
            </p>
          </div>
        </div>
        {fileErrors.length > 0 && (
          <div className="mt-2 rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-semibold text-error">
            {fileErrors.map(message => (
              <p key={message}>{message}</p>
            ))}
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <>
          {/* ---- pricing mode ---- */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-bold text-muted-foreground">Pricing mode</p>
              <div className="flex w-full flex-wrap rounded-lg border border-border bg-surface-2 p-0.5 sm:w-auto">
                {(['same', 'individual'] as const).map(mode => (
                  <button
                    key={mode}
                    onClick={() => switchPricingMode(mode)}
                    aria-pressed={pricingMode === mode}
                    disabled={busy}
                    className={`min-h-7 min-w-0 flex-1 rounded-md px-2 py-1.5 text-center text-[11px] font-black leading-tight sm:flex-none ${
                      pricingMode === mode
                        ? 'bg-brand text-brand-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode === 'same' ? 'Same price for all' : 'Price individually'}
                  </button>
                ))}
              </div>
            </div>

            {pricingMode === 'same' && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-bold text-muted-foreground">
                  Non-exclusive price{' '}
                  <span className="ml-2 rounded-full bg-brand px-2 py-1 text-[10px] text-brand-foreground">
                    {sharedPrice === 0 ? 'FREE' : `$${sharedPrice}`}
                  </span>
                  <input
                    aria-label="Shared price"
                    type="range"
                    min="0"
                    max={MAX_PRICE_DOLLARS}
                    step="5"
                    value={sharedPrice}
                    onChange={e => {
                      const next = Number(e.target.value)
                      setSharedPrice(next)
                      setRows(prev =>
                        prev.map(row => (row.status === 'done' ? row : { ...row, price: next }))
                      )
                    }}
                    className="mt-3 h-7 w-full accent-brand"
                    disabled={busy}
                  />
                  <span className="mt-1 block text-xs">{sharedPrice === 0 ? '$0 — Free' : `$${sharedPrice}`}</span>
                  <span className="mt-1 block text-xs font-semibold text-brand">
                    <EarningsPreview amountCents={sharedPrice * 100} feePercent={fees.feePercent} />
                  </span>
                </label>
                <label className="text-xs font-bold text-muted-foreground">
                  Exclusive license price (optional, applies to all)
                  <input
                    aria-label="Shared exclusive price"
                    type="number"
                    min="0.5"
                    max={MAX_PRICE_DOLLARS}
                    step="0.01"
                    value={sharedExclusive}
                    onChange={e => {
                      const value = e.target.value
                      setSharedExclusive(value)
                      setRows(prev =>
                        prev.map(row => (row.status === 'done' ? row : { ...row, exclusivePrice: value }))
                      )
                    }}
                    className="input mt-2"
                    placeholder="Optional — e.g. 299"
                    inputMode="decimal"
                    disabled={busy}
                  />
                  {sharedExclusive.trim() !== '' && Number(sharedExclusive) > 0 && (
                    <span className="mt-1 block text-xs font-semibold text-brand">
                      <EarningsPreview
                        amountCents={Math.round(Number(sharedExclusive) * 100)}
                        feePercent={fees.feePercent}
                      />
                    </span>
                  )}
                  <span className="mt-1 block min-h-4 text-xs font-semibold text-error">
                    {validateExclusivePrice(sharedExclusive, sharedPrice, fees.minPaidPriceCents)}
                  </span>
                </label>
              </div>
            )}
            <p className="mt-2 text-[11px] text-muted-foreground">
              {pricingMode === 'same'
                ? 'Every beat gets this price when published.'
                : 'Rows are pre-filled with the shared prices — adjust each one below.'}
            </p>
          </div>

          {/* ---- apply-to-all settings ---- */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="text-xs font-bold text-muted-foreground">Apply to all</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sharedPlaylistRef}
                  onChange={e => setSharedPlaylistRef(e.target.value)}
                  aria-label="Playlist to apply to all rows"
                  className="input input-select min-h-9 w-full min-w-0 py-1.5 pr-8 text-xs sm:max-w-56"
                  disabled={busy || playlistOptionsLoading}
                >
                  <option value="">Choose playlist…</option>
                  <option value="__none__">No playlist</option>
                  {playlistOptions
                    .filter(option => !option.isFull)
                    .map(option => (
                      <option key={option.id} value={option.id}>
                        {option.title} ({usedSlots(option.id)}/{MAX_BEATS_PER_PLAYLIST})
                      </option>
                    ))}
                  {drafts.map(draft => (
                    <option key={draft.id} value={draft.id}>
                      {draft.title || 'Untitled'} (new · {usedSlots(draft.id)}/{MAX_BEATS_PER_PLAYLIST})
                    </option>
                  ))}
                </select>
                <button
                  onClick={applyPlaylistToAll}
                  disabled={busy}
                  className="inline-flex min-h-7 max-w-full items-center rounded-full border border-border px-3 py-1.5 text-center text-[10px] font-black leading-tight whitespace-normal hover:bg-surface-2 disabled:opacity-40"
                >
                  APPLY PLAYLIST
                </button>
                <button
                  type="button"
                  onClick={() => openNewDraftDialog(null)}
                  disabled={busy}
                  className="inline-flex min-h-7 max-w-full items-center rounded-full border border-border px-3 py-1.5 text-center text-[10px] font-black leading-tight whitespace-normal hover:bg-surface-2 disabled:opacity-40"
                >
                  NEW PLAYLIST
                </button>
                <TagInput value={sharedTags} onChange={setSharedTags} />
                <button
                  onClick={applySharedTags}
                  disabled={busy}
                  className="inline-flex min-h-7 max-w-full items-center rounded-full border border-border px-3 py-1.5 text-center text-[10px] font-black leading-tight whitespace-normal hover:bg-surface-2 disabled:opacity-40"
                >
                  APPLY TAGS
                </button>
                <button
                  onClick={applyPlaylistArtworkToAll}
                  disabled={busy}
                  title="Clear every beat's custom artwork"
                  className="inline-flex min-h-7 max-w-full items-center rounded-full border border-border px-3 py-1.5 text-center text-[10px] font-black leading-tight whitespace-normal hover:bg-surface-2 disabled:opacity-40"
                >
                  CLEAR BEAT ARTWORK
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Beats without their own artwork inherit the cover of the playlist they are added to.
              </p>
            </div>
          </div>

          {drafts.length > 0 && (
            <div className="rounded-2xl border border-border bg-surface p-4">
              <p className="text-xs font-bold text-muted-foreground">New playlists in this batch</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {drafts.map(draft => {
                  const created = Boolean(createdDraftIds[draft.id])
                  return (
                    <div
                      key={draft.id}
                      className="flex items-center gap-2 rounded-xl border border-border bg-surface-2/50 px-3 py-2"
                    >
                      <span className="text-xs font-black">
                        {draft.title || 'Untitled'} · {usedSlots(draft.id)}/{MAX_BEATS_PER_PLAYLIST}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditDraftDialog(draft)}
                        disabled={busy || created}
                        className="inline-flex min-h-7 items-center px-1 text-[10px] font-black underline disabled:opacity-40"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDraft(draft.id)}
                        disabled={busy || created}
                        aria-label={`Delete draft playlist ${draft.title}`}
                        className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-error disabled:opacity-40"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* ---- review rows ---- */}
          <div className="flex flex-col gap-2">
            {rows.map((row, index) => {
              const error = rowError(row, fees.minPaidPriceCents)
              const hasOwnArtwork = Boolean(row.artworkFile || row.artworkPreset)
              const inheritedCover = hasOwnArtwork || !row.playlistRef
                ? null
                : playlistCoverForRef(row.playlistRef)
              const ownPresetCss = row.artworkPreset
                ? ARTWORK_PRESETS.find(item => item.id === row.artworkPreset)?.css ?? null
                : null
              return (
                <div
                  key={row.id}
                  className={`rounded-2xl border p-3 ${
                    row.status === 'error'
                      ? 'border-error/40 bg-error/[.04]'
                      : row.status === 'done'
                        ? 'border-success/30 bg-success/[.04]'
                        : 'border-border bg-surface'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-col">
                      <button
                        onClick={() => moveRow(row.id, -1)}
                        disabled={busy || index === 0}
                        aria-label={`Move ${row.title} up`}
                        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        onClick={() => moveRow(row.id, 1)}
                        disabled={busy || index === rows.length - 1}
                        aria-label={`Move ${row.title} down`}
                        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                      >
                        <ArrowDown size={13} />
                      </button>
                    </div>

                    <span className="w-5 text-center text-xs font-black tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>

                    {/* artwork chip — each row owns its file input */}
                    <label
                      title={
                        hasOwnArtwork
                          ? 'Change this beat\'s own artwork'
                          : 'Add artwork for this beat (optional — otherwise it inherits the playlist artwork)'
                      }
                      className={`relative size-11 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-2 focus-within:ring-2 focus-within:ring-brand ${
                        busy || row.status === 'done' ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
                      }`}
                    >
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm,video/quicktime,.mov"
                        aria-label={
                          hasOwnArtwork
                            ? `Change artwork for ${row.title}`
                            : `Add artwork for ${row.title}`
                        }
                        className="absolute inset-0 z-[1] size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                        disabled={busy || row.status === 'done'}
                        onChange={e => {
                          const picked = e.target.files?.[0]
                          if (picked) handleRowArtwork(row.id, picked)
                          e.target.value = ''
                        }}
                      />
                      {row.artworkPreview ? (
                        <img
                          src={row.artworkPreview}
                          alt=""
                          className="pointer-events-none size-full object-cover"
                        />
                      ) : inheritedCover?.url ? (
                        <img
                          src={inheritedCover.url}
                          alt=""
                          className="pointer-events-none size-full object-cover opacity-80"
                        />
                      ) : ownPresetCss || inheritedCover?.presetCss ? (
                        <span
                          className="pointer-events-none block size-full"
                          style={{ background: ownPresetCss ?? inheritedCover?.presetCss ?? undefined }}
                        />
                      ) : (
                        <span className="pointer-events-none grid size-full place-items-center text-muted-foreground">
                          <ImagePlus size={18} />
                        </span>
                      )}
                    </label>

                    <input
                      value={row.title}
                      onChange={e => updateRow(row.id, { title: e.target.value })}
                      aria-label={`Title for ${row.file.name}`}
                      className="input min-w-0 flex-1 px-2 py-1.5 text-sm"
                      disabled={busy || row.status === 'done'}
                    />

                    <input
                      value={row.bpm}
                      onChange={e => updateRow(row.id, { bpm: e.target.value.replace(/\D/g, '') })}
                      aria-label={`BPM for ${row.title}`}
                      placeholder="BPM"
                      inputMode="numeric"
                      className="input w-16 px-2 py-1.5 text-center text-sm"
                      disabled={busy || row.status === 'done'}
                    />
                    <input
                      value={row.musicalKey}
                      onChange={e => updateRow(row.id, { musicalKey: e.target.value })}
                      aria-label={`Key for ${row.title}`}
                      placeholder="Key"
                      className="input w-20 px-2 py-1.5 text-sm"
                      disabled={busy || row.status === 'done'}
                    />

                    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
                      <label className="text-[10px] font-bold text-muted-foreground">
                        $
                        <input
                          aria-label={`Price for ${row.title}`}
                          type="number"
                          min="0"
                          max={MAX_PRICE_DOLLARS}
                          step="5"
                          value={row.price}
                          onChange={e => updateRow(row.id, { price: Number(e.target.value) })}
                          disabled={pricingMode === 'same' || busy || row.status === 'done'}
                          readOnly={pricingMode === 'same'}
                          className="w-16 rounded-lg border border-border bg-surface-2 px-2 py-1 text-sm font-black tabular-nums outline-none focus:border-brand/60 disabled:opacity-60"
                        />
                      </label>
                      <input
                        aria-label={`Exclusive price for ${row.title}`}
                        type="number"
                        min="0.5"
                        max={MAX_PRICE_DOLLARS}
                        step="0.01"
                        value={row.exclusivePrice}
                        onChange={e => updateRow(row.id, { exclusivePrice: e.target.value })}
                        placeholder="excl."
                        disabled={pricingMode === 'same' || busy || row.status === 'done'}
                        readOnly={pricingMode === 'same'}
                        className="w-20 rounded-lg border border-border bg-surface-2 px-2 py-1 text-sm outline-none focus:border-brand/60 disabled:opacity-60"
                      />
                    </div>

                    {row.status !== 'done' && (
                      <button
                        onClick={() => removeRow(row.id)}
                        disabled={busy}
                        aria-label={`Remove ${row.title}`}
                        className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 hover:text-error disabled:opacity-40"
                      >
                        <X size={14} />
                      </button>
                    )}
                    {row.status === 'done' && <Check size={16} className="text-success" />}
                  </div>

                  {/* playlist + tags row */}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <select
                      value={row.playlistRef ?? ''}
                      onChange={e => {
                        const value = e.target.value
                        if (value === '__new__') {
                          openNewDraftDialog(row.id)
                          return
                        }
                        assignRowPlaylist(row.id, value || null)
                      }}
                      aria-label={`Playlist for ${row.title}`}
                      className="input input-select min-h-9 w-full min-w-0 py-1.5 pr-8 text-xs sm:max-w-56"
                      disabled={busy || row.status === 'done'}
                    >
                      <option value="">No playlist</option>
                      {playlistOptions
                        .filter(option => !option.isFull || option.id === row.playlistRef)
                        .map(option => (
                          <option
                            key={option.id}
                            value={option.id}
                            disabled={
                              usedSlots(option.id) >= MAX_BEATS_PER_PLAYLIST &&
                              option.id !== row.playlistRef
                            }
                          >
                            {option.title} ({usedSlots(option.id)}/{MAX_BEATS_PER_PLAYLIST}
                            {option.isFull ? ' · Full' : ''})
                          </option>
                        ))}
                      {drafts.map(draft => {
                        const slots = usedSlots(draft.id)
                        const full = slots >= MAX_BEATS_PER_PLAYLIST && row.playlistRef !== draft.id
                        return (
                          <option key={draft.id} value={draft.id} disabled={full}>
                            {draft.title || 'Untitled'} (new · {slots}/{MAX_BEATS_PER_PLAYLIST})
                          </option>
                        )
                      })}
                      {row.playlistRef &&
                        row.playlistRef !== '__new__' &&
                        !draftById(row.playlistRef) &&
                        !playlistOptions.some(option => option.id === row.playlistRef) && (
                          <option value={row.playlistRef}>Current playlist</option>
                        )}
                      <option value="__new__">+ New playlist…</option>
                    </select>
                    <span className="text-[10px] text-muted-foreground">
                      <span className="font-bold">Artwork:</span>{' '}
                      {hasOwnArtwork
                        ? 'Custom'
                        : row.playlistRef
                          ? `Inherits “${playlistTitleForRef(row.playlistRef)}”`
                          : 'None'}
                    </span>
                    {hasOwnArtwork && row.status !== 'done' && (
                      <button
                        type="button"
                        onClick={() => clearRowArtwork(row.id)}
                        disabled={busy}
                        className="inline-flex min-h-7 items-center rounded-full border border-border px-2.5 text-[10px] font-black text-muted-foreground hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
                      >
                        Remove artwork
                      </button>
                    )}
                    {row.status !== 'done' && (
                      <>
                        <TagInput
                          value={row.tags}
                          onChange={tags => updateRow(row.id, { tags })}
                        />
                        {pricingMode === 'individual' && (
                          <span className="text-[11px] font-semibold text-brand">
                            <EarningsPreview amountCents={row.price * 100} feePercent={fees.feePercent} />
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* progress / error */}
                  {row.status === 'uploading' && (
                    <div className="mt-2">
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <div className="h-full bg-brand transition-all" style={{ width: `${row.progress}%` }} />
                      </div>
                    </div>
                  )}
                  {row.status === 'error' && (
                    <div className="mt-2 flex items-center gap-2 text-xs font-bold text-error">
                      {row.error}
                      <button
                        onClick={() => void publish(true)}
                        disabled={busy}
                        className="rounded-full border border-error/40 px-2.5 py-1 text-[10px] font-black hover:bg-error/10 disabled:opacity-40"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* ---- publish ---- */}
          <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-4 sm:justify-end">
            <Button
              onClick={() => void publish(false)}
              disabled={busy || !allValid || paidBlocked}
              className="h-auto min-h-9 max-w-full whitespace-normal px-4 py-2 text-center leading-tight bg-brand font-black text-brand-foreground disabled:opacity-50"
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 animate-spin" size={16} /> Publishing…
                </>
              ) : (
                `Publish · ${rows.length} beat${rows.length === 1 ? '' : 's'}`
              )}
            </Button>
          </div>
          {publishError && <p className="text-sm font-semibold text-error">{publishError}</p>}
          {paidBlocked && (
            <PayoutsRequiredNotice blockers={payouts.info?.blockers} status={payouts.info?.status} />
          )}
          {!allValid && rows.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Publishing unlocks when every row has a title and valid prices.
            </p>
          )}
        </>
      )}

      {draftDialog && (
        <DraftPlaylistDialog
          dialog={draftDialog}
          error={draftDialogError}
          busy={busy}
          onChange={patch =>
            setDraftDialog(prev => (prev ? { ...prev, ...patch } : prev))
          }
          onError={setDraftDialogError}
          onClose={() => {
            setDraftDialog(null)
            setDraftDialogError('')
          }}
          onSave={saveDraftDialog}
        />
      )}
    </div>
  )
}

function DraftPlaylistDialog({
  dialog,
  error,
  busy,
  onChange,
  onError,
  onClose,
  onSave,
}: {
  dialog: DraftDialog
  error: string
  busy: boolean
  onChange: (patch: Partial<DraftDialog>) => void
  onError: (message: string) => void
  onClose: () => void
  onSave: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-scrim p-4 pb-24 lg:pb-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={dialog.draftId ? 'Edit new playlist' : 'New playlist'}
        className="flex max-h-[calc(100dvh-8rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-border bg-surface outline-none lg:max-h-[85vh]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-xl font-black">
            {dialog.draftId ? 'Edit new playlist' : 'New playlist'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
          >
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <label className="text-xs font-bold text-muted-foreground">
            Playlist title
            <input
              data-dialog-autofocus
              value={dialog.title}
              onChange={e => onChange({ title: e.target.value })}
              className="input mt-2"
              placeholder="e.g. November Tape Pack"
              disabled={busy}
            />
          </label>
          <label className="mt-4 block text-xs font-bold text-muted-foreground">
            Description (optional)
            <input
              value={dialog.description}
              onChange={e => onChange({ description: e.target.value })}
              className="input mt-2"
              placeholder="What ties these beats together?"
              disabled={busy}
            />
          </label>
          <div className="mt-4">
            <ArtworkSlot
              file={dialog.artworkFile}
              onFile={file => {
                if (file.size > ARTWORK_MAX) {
                  onError('Playlist artwork is larger than 20MB')
                  return
                }
                onError('')
                onChange({
                  artworkFile: file,
                  artworkPreview: URL.createObjectURL(file),
                  artworkPreset: null,
                })
              }}
              previewUrl={dialog.artworkPreview}
              onClearFile={() =>
                onChange({ artworkFile: null, artworkPreview: null, artworkPreset: 'acid' })
              }
              presetId={dialog.artworkFile ? null : dialog.artworkPreset}
              onPreset={presetId =>
                onChange({ artworkFile: null, artworkPreview: null, artworkPreset: presetId })
              }
              uploadLabel="Upload playlist cover artwork"
            />
          </div>
          {error && (
            <p role="alert" className="mt-3 text-xs font-semibold text-error">
              {error}
            </p>
          )}
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-border px-4 py-2 text-xs font-black hover:bg-surface-2 disabled:opacity-40"
          >
            Cancel
          </button>
          <Button
            onClick={onSave}
            disabled={busy}
            className="bg-brand font-black text-brand-foreground disabled:opacity-50"
          >
            {dialog.draftId ? 'Save playlist' : 'Create playlist'}
          </Button>
        </div>
      </div>
    </div>
  )
}
