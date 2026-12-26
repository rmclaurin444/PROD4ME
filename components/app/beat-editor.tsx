'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { EarningsPreview, useProducerFees, priceTooLowMessage } from '@/components/app/fees'
import type { ShapedBeat } from '@/lib/beats'
import { useDialogFocus } from '@/components/app/use-dialog-focus'
import { ArtworkSlot } from '@/components/app/artwork-slot'
import { AudioDropzone } from '@/components/app/audio-dropzone'
import { TagInput } from '@/components/app/tag-input'
import { computePeaks, readAudioDuration, uploadWithProgress } from '@/lib/upload-client'
import { MAX_BEATS_PER_PLAYLIST } from '@/lib/playlist-limits'

const AUDIO_MAX = 250 * 1024 * 1024
const ARTWORK_MAX = 20 * 1024 * 1024

type PlaylistOption = {
  id: string
  title: string
  beatCount: number
  isFull: boolean
}

async function presignUpload(kind: 'audio' | 'artwork', file: File) {
  const res = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, contentType: file.type, size: file.size }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not prepare upload')
  return data as { uploadUrl: string; key: string }
}

/** Full beat editor — metadata, artwork, audio replacement, pricing and visibility. */
export function BeatEditor({
  beat,
  onClose,
  onSaved,
}: {
  beat: ShapedBeat
  onClose: () => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState(beat.title)
  const [bpm, setBpm] = useState(beat.bpm !== null ? String(beat.bpm) : '')
  const [musicalKey, setMusicalKey] = useState(beat.musicalKey ?? '')
  const [tags, setTags] = useState<string[]>(beat.tags ?? [])
  const [price, setPrice] = useState(String(beat.price))
  const [exclusive, setExclusive] = useState(
    beat.exclusivePriceCents !== null ? String(beat.exclusivePriceCents / 100) : ''
  )
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>(beat.visibility ?? 'PUBLIC')

  const [playlistOptions, setPlaylistOptions] = useState<PlaylistOption[]>([])
  const [playlistOptionsLoading, setPlaylistOptionsLoading] = useState(true)
  const [playlistOptionsError, setPlaylistOptionsError] = useState('')
  const [playlistChoice, setPlaylistChoice] = useState<string>(beat.playlistId ?? '')
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('')
  const [newPlaylistDescription, setNewPlaylistDescription] = useState('')
  const [newPlaylistArtFile, setNewPlaylistArtFile] = useState<File | null>(null)
  const [newPlaylistArtPreview, setNewPlaylistArtPreview] = useState<string | null>(null)
  const [newPlaylistArtPreset, setNewPlaylistArtPreset] = useState<string | null>('acid')

  // Artwork: keep (own or inherited), clear (inherit playlist/none), preset, or uploaded file.
  const ownArt = beat.artSource === 'beat'
  const inheritedArt = beat.artSource === 'playlist'
  const [artMode, setArtMode] = useState<'keep' | 'file' | 'preset' | 'clear'>('keep')
  const [artFile, setArtFile] = useState<File | null>(null)
  const [artPreview, setArtPreview] = useState<string | null>(null)
  const [artPreset, setArtPreset] = useState<string | null>(
    ownArt ? beat.artPreset : inheritedArt ? beat.artPreset : null
  )

  // Audio replacement is optional; leaving it empty keeps the current file.
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioDuration, setAudioDuration] = useState<number | null>(null)
  const [audioPeaks, setAudioPeaks] = useState<number[] | null>(null)
  const [analyzingAudio, setAnalyzingAudio] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)

  const fees = useProducerFees()
  const sold = beat.exclusiveSold

  useEffect(() => {
    let cancelled = false
    fetch('/api/playlists/options')
      .then(async res => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not load playlists')
        if (!cancelled) setPlaylistOptions(data.playlists ?? [])
      })
      .catch(err => {
        if (!cancelled) setPlaylistOptionsError(err instanceof Error ? err.message : 'Could not load playlists')
      })
      .finally(() => {
        if (!cancelled) setPlaylistOptionsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const priceNum = Number(price)
  const priceError = (() => {
    if (!price.trim()) return 'Non-exclusive price is required'
    if (!Number.isFinite(priceNum)) return 'Must be a number'
    if (priceNum === 0) return ''
    if (priceNum * 100 < fees.minPaidPriceCents) return priceTooLowMessage(fees.minPaidPriceCents)
    if (priceNum > MAX_PRICE_DOLLARS) return `At most $${MAX_PRICE_DOLLARS}`
    return ''
  })()

  const exclusiveError = (() => {
    if (exclusive.trim() === '') return ''
    const value = Number(exclusive)
    if (!Number.isFinite(value)) return 'Must be a number'
    if (value * 100 < fees.minPaidPriceCents) return priceTooLowMessage(fees.minPaidPriceCents)
    if (value > MAX_PRICE_DOLLARS) return `At most $${MAX_PRICE_DOLLARS}`
    if (priceError === '' && value <= priceNum) return 'Must be greater than the non-exclusive price'
    return ''
  })()

  const handleAudio = async (file: File) => {
    setError('')
    if (file.size > AUDIO_MAX) {
      setError('Audio file is larger than 250MB')
      return
    }
    setAudioFile(file)
    setAnalyzingAudio(true)
    try {
      const [duration, peaks] = await Promise.all([readAudioDuration(file), computePeaks(file)])
      setAudioDuration(duration)
      setAudioPeaks(peaks)
    } finally {
      setAnalyzingAudio(false)
    }
  }

  const handleArtworkFile = (file: File) => {
    setError('')
    if (file.size > ARTWORK_MAX) {
      setError('Artwork is larger than 20MB')
      return
    }
    setArtFile(file)
    setArtPreview(URL.createObjectURL(file))
    setArtPreset(null)
    setArtMode('file')
  }

  const handleArtworkPreset = (id: string) => {
    setArtFile(null)
    setArtPreview(null)
    setArtPreset(id)
    setArtMode('preset')
  }

  const clearArtwork = () => {
    setArtFile(null)
    setArtPreview(null)
    setArtPreset(null)
    setArtMode('clear')
  }

  const handleNewPlaylistArtFile = (file: File) => {
    setError('')
    if (file.size > ARTWORK_MAX) {
      setError('Playlist artwork is larger than 20MB')
      return
    }
    setNewPlaylistArtFile(file)
    setNewPlaylistArtPreview(URL.createObjectURL(file))
    setNewPlaylistArtPreset(null)
  }

  const artworkPreviewUrl =
    artMode === 'file'
      ? artPreview
      : artMode === 'preset' || artMode === 'clear'
        ? null
        : ownArt
          ? beat.artUrl
          : beat.artSource === 'playlist'
            ? beat.artUrl
            : null
  const artworkPresetId = artMode === 'keep' ? artPreset : artMode === 'preset' || artMode === 'clear' ? artPreset : artPreset

  async function save() {
    setError('')
    if (!title.trim()) {
      setError('Beat title is required')
      return
    }
    if (priceError || exclusiveError) return
    if (playlistChoice === '__new__') {
      const playlistTitle = newPlaylistTitle.trim()
      if (!playlistTitle) {
        setError('Playlist title is required')
        return
      }
      if (playlistTitle.length > 80) {
        setError('Playlist title is too long (max 80 characters)')
        return
      }
      if (newPlaylistDescription.trim().length > 280) {
        setError('Description is too long (max 280 characters)')
        return
      }
    }

    setBusy(true)
    try {
      let artKey: string | null | undefined
      let artPresetValue: string | null | undefined
      if (artMode === 'file') {
        if (!artFile) throw new Error('Choose an artwork file first')
        const { uploadUrl, key } = await presignUpload('artwork', artFile)
        await uploadWithProgress(uploadUrl, artFile, () => {})
        artKey = key
        artPresetValue = null
      } else if (artMode === 'preset') {
        artKey = null
        artPresetValue = artPreset
      } else if (artMode === 'clear') {
        artKey = null
        artPresetValue = null
      }

      let audioKey: string | undefined
      if (audioFile) {
        const { uploadUrl, key } = await presignUpload('audio', audioFile)
        await uploadWithProgress(uploadUrl, audioFile, () => {})
        audioKey = key
      }


      const payload: Record<string, unknown> = {
        title: title.trim(),
        bpm: bpm.trim() === '' ? null : Number(bpm),
        musicalKey: musicalKey.trim() || null,
        tags,
        price: priceNum,
        exclusivePrice: exclusive.trim() === '' ? null : Number(exclusive),
        visibility,
      }
      if (artKey !== undefined) payload.artKey = artKey
      if (artPresetValue !== undefined) payload.artPreset = artPresetValue
      if (audioKey) {
        payload.audioKey = audioKey
        payload.durationSec = audioDuration
        payload.peaks = audioPeaks
      }

      if (playlistChoice === '__new__') {
        let playlistArtKey: string | null = null
        if (newPlaylistArtFile) {
          const { uploadUrl, key } = await presignUpload('artwork', newPlaylistArtFile)
          await uploadWithProgress(uploadUrl, newPlaylistArtFile, () => {})
          playlistArtKey = key
        }
        payload.newPlaylist = {
          title: newPlaylistTitle.trim(),
          description: newPlaylistDescription.trim() || null,
          artKey: playlistArtKey,
          artPreset: playlistArtKey ? null : newPlaylistArtPreset,
        }
      } else {
        const nextPlaylistId = playlistChoice || null
        if (nextPlaylistId !== (beat.playlistId ?? null)) {
          payload.playlistId = nextPlaylistId
        }
      }

      const res = await fetch(`/api/beats/${beat.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not update beat')
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update beat')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-scrim p-4 pb-24 lg:pb-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Edit beat ${beat.title}`}
        className="flex max-h-[calc(100dvh-8rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border bg-surface outline-none lg:max-h-[85vh]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Edit beat</p>
            <h2 className="mt-1 truncate text-2xl font-black">{beat.title}</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface-2"
          >
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-4">
              <label className="text-xs font-bold text-muted-foreground">
                Title
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="input mt-2"
                  disabled={busy}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-bold text-muted-foreground">
                  BPM
                  <input
                    value={bpm}
                    onChange={e => setBpm(e.target.value.replace(/[^0-9.]/g, ''))}
                    className="input mt-2"
                    inputMode="decimal"
                    placeholder="140"
                    disabled={busy}
                  />
                </label>
                <label className="text-xs font-bold text-muted-foreground">
                  Musical key
                  <input
                    value={musicalKey}
                    onChange={e => setMusicalKey(e.target.value)}
                    className="input mt-2"
                    placeholder="A minor"
                    disabled={busy}
                  />
                </label>
              </div>
              <div>
                <p className="mb-2 text-xs font-bold text-muted-foreground">Tags</p>
                <TagInput value={tags} onChange={setTags} max={8} suggestType="genre" />
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground">
                  Playlist
                  <select
                    value={playlistChoice}
                    onChange={e => setPlaylistChoice(e.target.value)}
                    className="input input-select mt-2 min-h-9"
                    disabled={busy || playlistOptionsLoading}
                  >
                    <option value="">No playlist</option>
                    {playlistOptions
                      .filter(option => !option.isFull || option.id === playlistChoice)
                      .map(option => (
                        <option key={option.id} value={option.id}>
                          {option.title} ({option.beatCount}/{MAX_BEATS_PER_PLAYLIST}
                          {option.isFull ? ' · Full' : ''})
                        </option>
                      ))}
                    {playlistChoice !== '' &&
                      playlistChoice !== '__new__' &&
                      !playlistOptions.some(option => option.id === playlistChoice) && (
                        <option value={playlistChoice}>Current playlist</option>
                      )}
                    <option value="__new__">+ New playlist…</option>
                  </select>
                </label>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  One playlist per beat. Choosing a playlist adds the beat at its end; choosing another moves it.
                </p>
                {playlistOptionsLoading && (
                  <p className="mt-1 text-[11px] text-muted-foreground">Loading playlists…</p>
                )}
                {playlistOptionsError && (
                  <p className="mt-1 text-[11px] font-semibold text-error">{playlistOptionsError}</p>
                )}
              </div>

              {playlistChoice === '__new__' && (
                <div className="rounded-2xl border border-border bg-surface-2/40 p-3">
                  <p className="text-xs font-bold text-muted-foreground">New playlist</p>
                  <label className="mt-3 block text-xs font-bold text-muted-foreground">
                    Playlist title
                    <input
                      value={newPlaylistTitle}
                      onChange={e => setNewPlaylistTitle(e.target.value)}
                      className="input mt-2"
                      placeholder="e.g. November Tape Pack"
                      disabled={busy}
                    />
                  </label>
                  <label className="mt-3 block text-xs font-bold text-muted-foreground">
                    Description (optional)
                    <input
                      value={newPlaylistDescription}
                      onChange={e => setNewPlaylistDescription(e.target.value)}
                      className="input mt-2"
                      placeholder="What ties these beats together?"
                      disabled={busy}
                    />
                  </label>
                  <div className="mt-3">
                    <ArtworkSlot
                      file={newPlaylistArtFile}
                      onFile={handleNewPlaylistArtFile}
                      previewUrl={newPlaylistArtPreview}
                      onClearFile={() => {
                        setNewPlaylistArtFile(null)
                        setNewPlaylistArtPreview(null)
                        setNewPlaylistArtPreset('acid')
                      }}
                      presetId={newPlaylistArtFile ? null : newPlaylistArtPreset}
                      onPreset={presetId => {
                        setNewPlaylistArtFile(null)
                        setNewPlaylistArtPreview(null)
                        setNewPlaylistArtPreset(presetId)
                      }}
                      uploadLabel="Upload playlist cover artwork"
                    />
                  </div>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-bold text-muted-foreground">Visibility</p>
                <div className="flex gap-2 rounded-xl border border-border bg-surface-2/50 p-1">
                  {(['PUBLIC', 'PRIVATE'] as const).map(value => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={visibility === value}
                      onClick={() => setVisibility(value)}
                      className={`flex-1 rounded-lg px-3 py-2 text-xs font-black ${
                        visibility === value ? 'bg-brand text-brand-foreground' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {value === 'PUBLIC' ? 'Public' : 'Private'}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Private beats stay out of discovery, public profiles, search and the leaderboard. Existing licenses still work.
                </p>
              </div>

              <div className="rounded-2xl border border-border bg-surface-2/40 p-3">
                <p className="text-xs font-bold text-muted-foreground">Replace audio file (optional)</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {audioFile
                    ? 'The new audio replaces the current file when you save.'
                    : 'Leave empty to keep the current audio.'}
                </p>
                <div className="mt-3">
                  <AudioDropzone
                    file={audioFile}
                    onFile={file => void handleAudio(file)}
                    onClear={() => {
                      setAudioFile(null)
                      setAudioDuration(null)
                      setAudioPeaks(null)
                    }}
                    durationSec={audioFile ? audioDuration : beat.durationSec}
                    disabled={busy}
                  />
                </div>
                {analyzingAudio && (
                  <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={13} className="animate-spin" /> Reading audio…
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <ArtworkSlot
                  file={artFile}
                  onFile={handleArtworkFile}
                  previewUrl={artworkPreviewUrl}
                  onClearFile={clearArtwork}
                  presetId={artworkPresetId}
                  onPreset={handleArtworkPreset}
                  allowClear={ownArt || artMode === 'file'}
                />
                {artMode === 'keep' && inheritedArt && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Using the playlist cover. Upload or pick a preset to override it for this beat.
                  </p>
                )}
                {artMode === 'clear' && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Beat artwork removed — it will inherit its playlist cover, or show the default placeholder.
                  </p>
                )}
                {((ownArt && artMode === 'keep') || artMode === 'preset' || artMode === 'file') && (
                  <button
                    type="button"
                    onClick={clearArtwork}
                    className="mt-2 inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-bold text-muted-foreground underline hover:bg-surface-2 hover:text-foreground"
                  >
                    Remove custom artwork
                  </button>
                )}
              </div>

              <label className="text-xs font-bold text-muted-foreground">
                Non-exclusive price
                <input
                  value={price}
                  onChange={e => setPrice(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="input mt-2"
                  inputMode="decimal"
                  placeholder="35"
                  disabled={busy}
                />
                <span className="mt-1 block min-h-4 text-xs font-semibold text-error">{priceError}</span>
                <span className="mt-1 block text-xs font-semibold text-brand">
                  <EarningsPreview amountCents={priceNum * 100} feePercent={fees.feePercent} />
                </span>
              </label>

              <label className="text-xs font-bold text-muted-foreground">
                Exclusive license price (optional — sells once)
                <input
                  value={exclusive}
                  onChange={e => setExclusive(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="input mt-2 disabled:opacity-50"
                  inputMode="decimal"
                  placeholder="299"
                  disabled={busy || sold}
                />
                <span className="mt-1 block text-xs text-muted-foreground">
                  {sold ? 'The exclusive has sold — price can no longer change.' : 'Blank means not offered.'}
                </span>
                {exclusive.trim() !== '' && Number(exclusive) > 0 && (
                  <span className="mt-1 block text-xs font-semibold text-brand">
                    <EarningsPreview amountCents={Math.round(Number(exclusive) * 100)} feePercent={fees.feePercent} />
                  </span>
                )}
                <span className="mt-1 block min-h-4 text-xs font-semibold text-error">{exclusiveError}</span>
              </label>
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-sm font-semibold text-error">
              {error}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-border px-4 py-2 text-xs font-black hover:bg-surface-2 disabled:opacity-40"
          >
            Cancel
          </button>
          <Button
            onClick={() => void save()}
            disabled={busy || !!priceError || !!exclusiveError || analyzingAudio}
            className="bg-brand font-black text-brand-foreground disabled:opacity-50"
          >
            {busy ? <Loader2 className="mr-2 animate-spin" size={16} /> : null}
            Save beat
          </Button>
        </div>
      </div>
    </div>
  )
}
