'use client'

import { useEffect, useRef, useState } from 'react'
import { AudioLines, Check, Loader2, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TagInput } from '@/components/app/tag-input'
import { ArtworkSlot } from '@/components/app/artwork-slot'
import { AudioDropzone } from '@/components/app/audio-dropzone'
import { BulkUploadView } from '@/components/app/bulk-upload'
import { BeatEditor } from '@/components/app/beat-editor'
import { YouTubeFallbackUploader, YouTubeImportDialog } from '@/components/app/youtube-import'
import type { ShapedBeat } from '@/lib/beats'
import { PayoutsRequiredNotice, usePayouts } from '@/components/app/payouts'
import { EarningsPreview, useProducerFees, priceTooLowMessage, earningsCents } from '@/components/app/fees'
import { readAudioDuration, uploadWithProgress, computePeaks } from '@/lib/upload-client'
import { routeImportSelection } from '@/lib/youtube/import-form'
import type { YouTubeImportView } from '@/lib/youtube/types'

const AUDIO_MAX = 250 * 1024 * 1024
const ARTWORK_MAX = 20 * 1024 * 1024

/** Exclusive price as whole cents for the earnings preview. */
function earningsPreviewExclusive(value: string): number {
  return Math.round(Number(value) * 100)
}

/** Exclusive price validation — the minimum paid price comes from the fees. */
export function validateExclusivePrice(
  value: string,
  price: number,
  minPaidPriceCents: number
): string {
  if (value.trim() === '') return ''
  const exclusive = Number(value)
  if (!Number.isFinite(exclusive)) return 'Exclusive price must be a number'
  if (exclusive * 100 < minPaidPriceCents) return priceTooLowMessage(minPaidPriceCents)
  if (exclusive > 600) return 'Exclusive price must be at most $600'
  if (exclusive <= price) return 'Exclusive price must be greater than the non-exclusive price'
  return ''
}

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

export function UploadView({ onPublished }: { onPublished?: () => void } = {}) {
  const [mode, setMode] = useState<'single' | 'bulk'>('single')
  const [title, setTitle] = useState('')
  const [bpm, setBpm] = useState('')
  const [musicalKey, setMusicalKey] = useState('')
  const [price, setPrice] = useState(35)
  const [exclusivePrice, setExclusivePrice] = useState('')
  const [tags, setTags] = useState<string[]>([])

  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  const [audioPeaks, setAudioPeaks] = useState<number[] | null>(null)
  const [importAudioKey, setImportAudioKey] = useState<string | null>(null)

  const [artworkFile, setArtworkFile] = useState<File | null>(null)
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null)
  const [artworkPreset, setArtworkPreset] = useState<string | null>('acid')
  const [artKey, setArtKey] = useState<string | null>(null)

  const [youtubeAvailable, setYoutubeAvailable] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [bulkRowCount, setBulkRowCount] = useState(0)
  const [bulkImportIds, setBulkImportIds] = useState<string[]>([])
  const [singleImportId, setSingleImportId] = useState<string | null>(null)
  const [singleImport, setSingleImport] = useState<YouTubeImportView | null>(null)
  const appliedImportRef = useRef<string | null>(null)

  const [stage, setStage] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [uploadedBeat, setUploadedBeat] = useState<ShapedBeat | null>(null)
  const [editingPlaylist, setEditingPlaylist] = useState(false)

  const busy = stage !== null

  // Prompt 17: paid beats need active payouts (the server checks too)
  const payouts = usePayouts()
  // Prompt 19: live fee + minimum paid price for the earnings previews
  const fees = useProducerFees()
  const paidBlocked =
    payouts.info !== null &&
    payouts.info.status !== 'ACTIVE' &&
    (price > 0 || exclusivePrice.trim() !== '')

  const handleAudio = async (file: File) => {
    setError('')
    if (file.size > AUDIO_MAX) {
      setError('Audio file is larger than 250MB')
      return
    }
    setImportAudioKey(null)
    setAudioFile(file)
    const [d, peaks] = await Promise.all([readAudioDuration(file), computePeaks(file)])
    setAudioDuration(d)
    setAudioPeaks(peaks)
  }

  const handleArtwork = (file: File) => {
    setError('')
    if (file.size > ARTWORK_MAX) {
      setError('Artwork is larger than 20MB')
      return
    }
    setArtKey(null)
    setArtworkFile(file)
    setArtworkPreview(URL.createObjectURL(file))
  }

  const replaceWithOriginalAudio = () => {
    setError('')
    setImportAudioKey(null)
    setAudioFile(null)
    setAudioDuration(null)
    setAudioPeaks(null)
  }

  // Runtime availability + restoring unpublished imports after a page refresh.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/youtube/availability', { cache: 'no-store' })
        const data = await res.json()
        if (cancelled || !data.available) return
        setYoutubeAvailable(true)
        const params = new URLSearchParams(window.location.search)
        const youtubeParam = params.get('youtube')
        if (youtubeParam) {
          params.delete('youtube')
          const rest = params.toString()
          window.history.replaceState(
            window.history.state,
            '',
            `${window.location.pathname}${rest ? `?${rest}` : ''}`,
          )
          if (youtubeParam === 'connected') setPickerOpen(true)
          else if (youtubeParam === 'error' || youtubeParam === 'cancelled') {
            setError(
              youtubeParam === 'cancelled'
                ? 'YouTube connection was cancelled'
                : 'Could not connect YouTube. Try again.',
            )
          }
        }
        const pendingRes = await fetch('/api/youtube/imports?pending=1', { cache: 'no-store' })
        if (!pendingRes.ok) return
        const pendingData = await pendingRes.json()
        const pending = (pendingData.imports ?? []) as YouTubeImportView[]
        if (cancelled || pending.length === 0) return
        if (pending.length === 1) {
          setMode('single')
          setSingleImportId(pending[0].id)
          setSingleImport(pending[0])
        } else {
          setMode('bulk')
          setBulkImportIds(Array.from(new Set(pending.map(item => item.id))))
        }
      } catch {
        // Import API unavailable; normal single/bulk uploads keep working.
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const shouldPollSingleImport =
    Boolean(singleImportId) &&
    (!singleImport || singleImport.status === 'QUEUED' || singleImport.status === 'PROCESSING')

  // Poll one active single-video import until it is ready or needs fallback.
  useEffect(() => {
    if (!singleImportId || !shouldPollSingleImport) return
    let stopped = false
    let timer: number | null = null
    const poll = async () => {
      try {
        const res = await fetch(`/api/youtube/imports/${singleImportId}`, { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        if (stopped || !data.import) return
        const next = data.import as YouTubeImportView
        setSingleImport(next)
        if (next.status === 'QUEUED' || next.status === 'PROCESSING') {
          timer = window.setTimeout(() => void poll(), 2000)
        }
      } catch {
        if (!stopped) timer = window.setTimeout(() => void poll(), 3000)
      }
    }
    void poll()
    return () => {
      stopped = true
      if (timer) window.clearTimeout(timer)
    }
  }, [singleImportId, shouldPollSingleImport])

  // Prefill the single form once the worker has audio, artwork and peaks.
  useEffect(() => {
    if (!singleImport || singleImport.status !== 'READY') return
    if (appliedImportRef.current === singleImport.id) return
    appliedImportRef.current = singleImport.id
    setTitle(singleImport.title)
    setImportAudioKey(singleImport.audioKey)
    setAudioFile(null)
    setAudioDuration(singleImport.durationSec)
    setAudioPeaks(singleImport.peaks)
    setArtKey(singleImport.artKey)
    setArtworkFile(null)
    setArtworkPreview(singleImport.artUrl ?? singleImport.thumbnailUrl ?? null)
    setArtworkPreset('acid')
    setError('')
  }, [singleImport])

  const handleImportsCreated = (imports: YouTubeImportView[]) => {
    if (imports.length === 0) return
    if (routeImportSelection(imports.length) === 'single') {
      const record = imports[0]
      setMode('single')
      setBulkImportIds([])
      setSingleImportId(record.id)
      setSingleImport(record)
      setTitle(record.title)
      setImportAudioKey(null)
      setAudioFile(null)
      setAudioDuration(null)
      setAudioPeaks(null)
      setArtKey(null)
      setArtworkFile(null)
      setArtworkPreview(record.thumbnailUrl ?? null)
      setArtworkPreset(null)
      setError('')
      setDone(false)
      appliedImportRef.current = null
    } else {
      setMode('bulk')
      setBulkImportIds(prev => Array.from(new Set([...prev, ...imports.map(item => item.id)])))
    }
  }

  const discardSingleImport = async () => {
    if (!singleImportId) return
    try {
      await fetch(`/api/youtube/imports/${singleImportId}`, { method: 'DELETE' })
    } catch {
      // discard is best effort; the 24h cleanup still removes it
    }
    setSingleImportId(null)
    setSingleImport(null)
    setImportAudioKey(null)
    setTitle('')
    setAudioDuration(null)
    setAudioPeaks(null)
    setArtKey(null)
    setArtworkPreview(null)
    setArtworkPreset('acid')
    appliedImportRef.current = null
  }

  const reset = () => {
    setTitle('')
    setBpm('')
    setMusicalKey('')
    setPrice(35)
    setExclusivePrice('')
    setTags([])
    setAudioFile(null)
    setAudioDuration(null)
    setAudioPeaks(null)
    setImportAudioKey(null)
    setArtworkFile(null)
    setArtworkPreview(null)
    setArtworkPreset('acid')
    setArtKey(null)
    setSingleImportId(null)
    setSingleImport(null)
    setBulkImportIds([])
    appliedImportRef.current = null
    setProgress(0)
    setDone(false)
    setUploadedBeat(null)
    setEditingPlaylist(false)
  }

  const handlePublish = async () => {
    setError('')

    if (!title.trim()) {
      setError('Beat title is required')
      return
    }
    if (!audioFile && !importAudioKey) {
      setError('Add an audio file')
      return
    }

    const exclusiveError = validateExclusivePrice(exclusivePrice, price, fees.minPaidPriceCents)
    if (exclusiveError) {
      setError(exclusiveError)
      return
    }

    try {
      let finalArtKey: string | null = artKey

      if (artworkFile) {
        setStage('Uploading artwork')
        setProgress(0)
        const { uploadUrl, key } = await presign('artwork', artworkFile)
        await uploadWithProgress(uploadUrl, artworkFile, setProgress)
        finalArtKey = key
      }

      let finalAudioKey: string
      if (audioFile) {
        setStage('Uploading audio')
        setProgress(0)
        const audio = await presign('audio', audioFile)
        await uploadWithProgress(audio.uploadUrl, audioFile, setProgress)
        finalAudioKey = audio.key
      } else {
        finalAudioKey = importAudioKey!
      }

      setStage('Saving beat')
      const res = await fetch('/api/beats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          bpm: bpm ? Number(bpm) : null,
          musicalKey: musicalKey.trim() || null,
          price,
          exclusivePrice: exclusivePrice.trim() === '' ? null : Number(exclusivePrice),
          tags,
          audioKey: finalAudioKey,
          artKey: finalArtKey,
          artPreset: finalArtKey ? null : artworkPreset,
          peaks: audioPeaks,
          durationSec: audioDuration,
          ...(singleImportId ? { importId: singleImportId } : {}),
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save beat')

      if (data.beat?.id) {
        try {
          const beatRes = await fetch(`/api/beats/${data.beat.id}`)
          if (beatRes.ok) {
            const beatData = await beatRes.json()
            if (beatData.beat) setUploadedBeat(beatData.beat)
          }
        } catch {
          // Success screen still works; adding to a playlist is also available later.
        }
      }

      onPublished?.()
      setStage(null)
      setDone(true)
    } catch (e: any) {
      setStage(null)
      setError(e?.message ?? 'Upload failed')
    }
  }

  if (done) {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-5 pb-28 pt-24 md:px-12">
        <div className="rounded-3xl border border-brand/30 bg-brand/[.06] p-8 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-brand text-brand-foreground">
            <Check size={28} />
          </div>
          <h1 className="mt-5 text-2xl font-black">Beat published</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your beat is now discoverable in the feed.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {uploadedBeat && (
              <Button
                onClick={() => setEditingPlaylist(true)}
                className="border border-border bg-surface font-black text-foreground hover:bg-surface-2"
              >
                Add to playlist
              </Button>
            )}
            <Button onClick={reset} className="bg-brand font-black text-brand-foreground">
              Upload another
            </Button>
          </div>
        </div>
        {uploadedBeat && editingPlaylist && (
          <BeatEditor
            beat={uploadedBeat}
            onClose={() => setEditingPlaylist(false)}
            onSaved={() => {
              setEditingPlaylist(false)
              onPublished?.()
            }}
          />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto px-5 pb-28 pt-24 md:px-12">
      <p className="text-xs font-bold uppercase tracking-widest text-brand">Creator studio</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl font-black">Upload a new beat</h1>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {youtubeAvailable && (
            <Button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="border border-border bg-surface font-black text-foreground hover:bg-surface-2"
            >
              <Video className="mr-1.5" size={16} /> Import from YouTube
            </Button>
          )}
          {/* single vs bulk */}
          <div className="flex min-w-0 flex-1 flex-wrap rounded-lg border border-border bg-surface p-0.5 sm:flex-none">
            {(
              [
                ['single', 'Single beat'],
                ['bulk', 'Bulk upload'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setMode(value)}
                aria-pressed={mode === value}
                className={`min-h-8 min-w-0 flex-1 rounded-md px-2 py-1.5 text-center text-[11px] font-black leading-tight sm:flex-none sm:px-3 sm:text-xs ${
                  mode === value ? 'bg-brand text-brand-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {mode === 'bulk' && (
        <BulkUploadView
          onPublished={onPublished}
          youTubeImportIds={bulkImportIds}
          onRowCountChange={setBulkRowCount}
          onImportDiscarded={id =>
            setBulkImportIds(prev => prev.filter(item => item !== id))
          }
        />
      )}
      {mode === 'single' && singleImportId && singleImport && singleImport.status !== 'READY' && (
        <div className="mt-8 rounded-3xl border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-brand">YouTube import</p>
              <h2 className="mt-1 truncate text-xl font-black">{singleImport.title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {singleImport.status === 'QUEUED'
                  ? 'Queued for download…'
                  : singleImport.status === 'PROCESSING'
                    ? 'Downloading and preparing audio and artwork…'
                    : singleImport.status === 'FALLBACK_REQUIRED'
                      ? 'Automatic download failed. Drop in an MP3, WAV or the video’s MP4.'
                      : 'This import is no longer available.'}
              </p>
            </div>
            {(singleImport.status === 'QUEUED' || singleImport.status === 'PROCESSING') && (
              <Loader2 className="shrink-0 animate-spin text-brand" size={20} />
            )}
          </div>
          {(singleImport.status === 'QUEUED' || singleImport.status === 'PROCESSING') && (
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-brand" />
            </div>
          )}
          {singleImport.status === 'FALLBACK_REQUIRED' && (
            <YouTubeFallbackUploader importRecord={singleImport} onUpdated={setSingleImport} />
          )}
          {(singleImport.status === 'FAILED' || singleImport.status === 'EXPIRED') && (
            <p className="mt-3 text-sm font-semibold text-error">
              {singleImport.errorMessage ?? 'This import failed. Start a new import.'}
            </p>
          )}
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => void discardSingleImport()}
              className="rounded-xl border border-border px-3 py-1.5 text-xs font-black hover:bg-surface-2"
            >
              Discard import
            </button>
          </div>
        </div>
      )}
      {mode === 'single' && (!singleImportId || singleImport?.status === 'READY') && (

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          {importAudioKey && !audioFile ? (
            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="flex items-start gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-brand-foreground">
                  <AudioLines size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">Imported audio ready</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {audioDuration ? `${Math.floor(audioDuration / 60)}:${String(audioDuration % 60).padStart(2, '0')}` : 'Ready'}
                    {' · '}editable before publishing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={replaceWithOriginalAudio}
                disabled={busy}
                className="mt-3 inline-flex min-h-8 items-center rounded-full border border-border px-3 py-1.5 text-[10px] font-black hover:bg-surface-2 disabled:opacity-40"
              >
                REPLACE WITH ORIGINAL AUDIO
              </button>
            </div>
          ) : (
            <AudioDropzone
              file={audioFile}
              onFile={handleAudio}
              onClear={() => {
                setAudioFile(null)
                setAudioDuration(null)
                setAudioPeaks(null)
              }}
              durationSec={audioDuration}
              disabled={busy}
            />
          )}

          <ArtworkSlot
            file={artworkFile}
            onFile={handleArtwork}
            previewUrl={artworkPreview}
            onClearFile={() => {
              setArtworkFile(null)
              setArtworkPreview(null)
              setArtKey(null)
            }}
            presetId={artworkPreset}
            onPreset={presetId => {
              setArtKey(null)
              setArtworkPreset(presetId)
            }}
          />
        </div>

        <div className="flex flex-col gap-4">
          <label className="text-xs font-bold text-muted-foreground">
            Beat title
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="input mt-2"
              placeholder="e.g. Late Checkout"
              disabled={busy}
            />
          </label>

          <div>
            <p className="mb-2 text-xs font-bold text-muted-foreground">Tags</p>
            <TagInput value={tags} onChange={setTags} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-bold text-muted-foreground">
              BPM
              <input
                value={bpm}
                onChange={e => setBpm(e.target.value.replace(/\D/g, ''))}
                className="input mt-2"
                placeholder="76"
                inputMode="numeric"
                disabled={busy}
              />
            </label>
            <label className="text-xs font-bold text-muted-foreground">
              Key
              <input
                value={musicalKey}
                onChange={e => setMusicalKey(e.target.value)}
                className="input mt-2"
                placeholder="F# minor"
                disabled={busy}
              />
            </label>
          </div>

          <label className="text-xs font-bold text-muted-foreground">
            Non-exclusive price{' '}
            <span className="ml-2 rounded-full bg-brand px-2 py-1 text-[10px] text-brand-foreground">
              {price === 0 ? 'FREE' : `$${price}`}
            </span>
            <input
              aria-label="Beat price"
              type="range"
              min="0"
              max="600"
              step="5"
              value={price}
              onChange={e => setPrice(Number(e.target.value))}
              className="mt-4 h-7 w-full accent-brand"
              disabled={busy}
            />
            <span className="mt-1 block text-xs text-muted-foreground">
              {price === 0 ? '$0 — Free' : `$${price}`}
            </span>
            <span className="mt-1 block text-xs font-semibold text-brand">
              <EarningsPreview amountCents={price * 100} feePercent={fees.feePercent} />
            </span>
          </label>

          <label className="text-xs font-bold text-muted-foreground">
            Exclusive license price{' '}
            <span className="ml-2 rounded-full bg-surface-2 px-2 py-1 text-[10px]">
              {exclusivePrice.trim() === '' ? 'NOT OFFERED' : `$${Number(exclusivePrice)}`}
            </span>
            <input
              aria-label="Exclusive license price"
              type="number"
              min="0.5"
              max="600"
              step="0.01"
              value={exclusivePrice}
              onChange={e => setExclusivePrice(e.target.value)}
              className="input mt-2"
              placeholder="Optional — e.g. 299"
              inputMode="decimal"
              disabled={busy}
            />
            <span className="mt-1 block text-xs text-muted-foreground">
              Blank means the exclusive license is not offered. This license sells once, then the beat closes.
            </span>
            {exclusivePrice.trim() !== '' && Number(exclusivePrice) > 0 && (
              <span className="mt-1 block text-xs font-semibold text-brand">
                <EarningsPreview amountCents={earningsPreviewExclusive(exclusivePrice)} feePercent={fees.feePercent} />
              </span>
            )}
            <span className="mt-1 block min-h-4 text-xs font-semibold text-error">
              {validateExclusivePrice(exclusivePrice, price, fees.minPaidPriceCents)}
            </span>
          </label>

          {busy && (
            <div>
              <div className="flex justify-between text-xs font-bold">
                <span>{stage}</span>
                <span>{progress}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
                <div
                  className="h-full bg-brand transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && <p className="text-sm font-semibold text-error">{error}</p>}

          {paidBlocked && (
            <PayoutsRequiredNotice blockers={payouts.info?.blockers} status={payouts.info?.status} />
          )}

          <Button
            onClick={handlePublish}
            disabled={busy || paidBlocked}
            className="bg-brand font-black text-brand-foreground disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="mr-2 animate-spin" size={16} /> Uploading…
              </>
            ) : (
              'Publish beat'
            )}
          </Button>
        </div>
      </div>
      )}
      {youtubeAvailable && (
        <YouTubeImportDialog
          open={pickerOpen}
          existingBulkRows={mode === 'bulk' ? bulkRowCount : 0}
          onClose={() => setPickerOpen(false)}
          onImportsCreated={handleImportsCreated}
        />
      )}
    </div>
  )
}
