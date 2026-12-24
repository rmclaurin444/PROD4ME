'use client'

import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { TagInput } from '@/components/app/tag-input'
import { ArtworkSlot } from '@/components/app/artwork-slot'
import { AudioDropzone } from '@/components/app/audio-dropzone'
import { BulkUploadView } from '@/components/app/bulk-upload'
import { PayoutsRequiredNotice, usePayouts } from '@/components/app/payouts'
import { EarningsPreview, useProducerFees, priceTooLowMessage, earningsCents } from '@/components/app/fees'
import { readAudioDuration, uploadWithProgress, computePeaks } from '@/lib/upload-client'
import { PREVIEW_MAX_SECONDS, PREVIEW_START_MAX_SECONDS } from '@/lib/preview/config'

const AUDIO_MAX = 250 * 1024 * 1024
const ARTWORK_MAX = 20 * 1024 * 1024

/** Inline validation for the 60s preview start offset. */
export function previewStartError(value: string, durationSec: number | null): string {
  const trimmed = value.trim()
  if (trimmed === '') return ''
  const seconds = Number(trimmed)
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > PREVIEW_START_MAX_SECONDS) {
    return 'Use a whole number of seconds from 0 to 3600'
  }
  if (durationSec !== null && durationSec > 0 && seconds >= durationSec) {
    return durationSec <= 1
      ? 'This beat is only 1 second long — use 0 as the preview start'
      : `Preview start must be before the beat ends (${durationSec}s)`
  }
  return ''
}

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

export function UploadView() {
  const [mode, setMode] = useState<'single' | 'bulk'>('single')
  const [title, setTitle] = useState('')
  const [bpm, setBpm] = useState('')
  const [musicalKey, setMusicalKey] = useState('')
  const [price, setPrice] = useState(35)
  const [exclusivePrice, setExclusivePrice] = useState('')
  const [previewStart, setPreviewStart] = useState('0')
  const [tags, setTags] = useState<string[]>([])

  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  const [audioPeaks, setAudioPeaks] = useState<number[] | null>(null)

  const [artworkFile, setArtworkFile] = useState<File | null>(null)
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null)
  const [artworkPreset, setArtworkPreset] = useState<string | null>('acid')

  const [stage, setStage] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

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
    setArtworkFile(file)
    setArtworkPreview(URL.createObjectURL(file))
  }

  const reset = () => {
    setTitle('')
    setBpm('')
    setMusicalKey('')
    setPrice(35)
    setExclusivePrice('')
    setPreviewStart('0')
    setTags([])
    setAudioFile(null)
    setAudioDuration(null)
    setAudioPeaks(null)
    setArtworkFile(null)
    setArtworkPreview(null)
    setArtworkPreset('acid')
    setProgress(0)
    setDone(false)
  }

  const handlePublish = async () => {
    setError('')

    if (!title.trim()) {
      setError('Beat title is required')
      return
    }
    if (!audioFile) {
      setError('Add an audio file')
      return
    }
    const startError = previewStartError(previewStart, audioDuration)
    if (startError) {
      setError(startError)
      return
    }
    const previewStartSec = previewStart.trim() === '' ? 0 : Number(previewStart)

    const exclusiveError = validateExclusivePrice(exclusivePrice, price, fees.minPaidPriceCents)
    if (exclusiveError) {
      setError(exclusiveError)
      return
    }

    try {
      let artKey: string | null = null

      if (artworkFile) {
        setStage('Uploading artwork')
        setProgress(0)
        const { uploadUrl, key } = await presign('artwork', artworkFile)
        await uploadWithProgress(uploadUrl, artworkFile, setProgress)
        artKey = key
      }

      setStage('Uploading audio')
      setProgress(0)
      const audio = await presign('audio', audioFile)
      await uploadWithProgress(audio.uploadUrl, audioFile, setProgress)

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
          audioKey: audio.key,
          artKey,
          artPreset: artKey ? null : artworkPreset,
          peaks: audioPeaks,
          durationSec: audioDuration,
          previewStartSec,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save beat')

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
          <div className="mt-6 flex justify-center gap-3">
            <Button onClick={reset} className="bg-brand font-black text-brand-foreground">
              Upload another
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto px-5 pb-28 pt-24 md:px-12">
      <p className="text-xs font-bold uppercase tracking-widest text-brand">Creator studio</p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl font-black">Upload a new beat</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            The feed plays a {PREVIEW_MAX_SECONDS}-second preview with an inaudible watermark — no
            audible tag. Your clean master stays private and is only delivered through a license or
            free download.
          </p>
        </div>
        {/* single vs bulk */}
        <div className="flex rounded-lg border border-border bg-surface p-0.5">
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
              className={`rounded-md px-3 py-1.5 text-xs font-black ${
                mode === value ? 'bg-brand text-brand-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'bulk' && <BulkUploadView />}
      {mode === 'single' && (

      <div className="mt-8 grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-4">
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

          <label className="text-xs font-bold text-muted-foreground">
            Feed preview starts at (seconds)
            <input
              type="number"
              min="0"
              max={audioDuration ? Math.max(0, audioDuration - 1) : PREVIEW_START_MAX_SECONDS}
              step="1"
              value={previewStart}
              onChange={e => setPreviewStart(e.target.value)}
              className="input mt-2"
              inputMode="numeric"
              disabled={busy}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">
              Whole seconds only, shorter than the beat. Feed plays up to {PREVIEW_MAX_SECONDS}s from
              here with an inaudible watermark. Default 0. No audible tag.
            </span>
            {previewStartError(previewStart, audioDuration) && (
              <span className="mt-1 block text-xs font-semibold text-error">
                {previewStartError(previewStart, audioDuration)}
              </span>
            )}
          </label>

          <ArtworkSlot
            file={artworkFile}
            onFile={handleArtwork}
            previewUrl={artworkPreview}
            onClearFile={() => {
              setArtworkFile(null)
              setArtworkPreview(null)
            }}
            presetId={artworkPreset}
            onPreset={setArtworkPreset}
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
              className="mt-4 min-h-6 w-full cursor-pointer accent-brand"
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
    </div>
  )
}
