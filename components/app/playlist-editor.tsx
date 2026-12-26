'use client'

import { useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, X } from 'lucide-react'
import type { ShapedPlaylist } from '@/lib/playlists'
import type { ShapedBeat } from '@/lib/beats'
import { MAX_PRICE_DOLLARS, formatMoney } from '@/lib/money'
import { EarningsPreview, useProducerFees, priceTooLowMessage } from '@/components/app/fees'
import { useDialogFocus } from '@/components/app/use-dialog-focus'
import { ArtworkSlot } from '@/components/app/artwork-slot'
import { uploadWithProgress } from '@/lib/upload-client'
import { MAX_BEATS_PER_PLAYLIST } from '@/lib/playlist-limits'

const ARTWORK_MAX = 20 * 1024 * 1024

async function presignArtwork(file: File) {
  const res = await fetch('/api/uploads/sign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'artwork', contentType: file.type, size: file.size }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not prepare upload')
  return data as { uploadUrl: string; key: string }
}

/**
 * Owner-only playlist editor: details, cover, visibility, add/remove/reorder
 * beats, bulk price change, and delete playlist. Shared by Dashboard and the
 * owner's Profile.
 */
export function PlaylistEditor({
  playlist,
  allBeats = [],
  onClose,
  onChanged,
}: {
  playlist: ShapedPlaylist
  allBeats?: ShapedBeat[]
  onClose: () => void
  onChanged: () => void
}) {
  const [title, setTitle] = useState(playlist.title)
  const [description, setDescription] = useState(playlist.description ?? '')
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>(playlist.visibility ?? 'PUBLIC')
  const [beats, setBeats] = useState<ShapedBeat[]>(playlist.beats)
  const [price, setPrice] = useState(playlist.beats[0]?.price ?? 0)
  const [exclusivePrice, setExclusivePrice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const [artMode, setArtMode] = useState<'keep' | 'file' | 'preset' | 'clear'>('keep')
  const [artFile, setArtFile] = useState<File | null>(null)
  const [artPreview, setArtPreview] = useState<string | null>(null)
  const [artPreset, setArtPreset] = useState<string | null>(playlist.artPreset)

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)

  // Prompt 19: live fee + minimum paid price for the earnings previews
  const fees = useProducerFees()

  async function patch(body: Record<string, unknown>, successMessage?: string): Promise<boolean> {
    setBusy(true)
    setError('')
    setInfo('')
    try {
      const res = await fetch(`/api/playlists/${playlist.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Update failed')
      if (successMessage) setInfo(successMessage)
      onChanged()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveDetails() {
    setError('')
    setInfo('')
    if (!title.trim()) {
      setError('Playlist title is required')
      return
    }
    setBusy(true)
    let artKey: string | null | undefined
    let artPresetValue: string | null | undefined
    try {
      if (artMode === 'file') {
        if (!artFile) throw new Error('Choose a cover image first')
        const { uploadUrl, key } = await presignArtwork(artFile)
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
      setBusy(false)
      const body: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || null,
        visibility,
      }
      if (artKey !== undefined) body.artKey = artKey
      if (artPresetValue !== undefined) body.artPreset = artPresetValue
      const saved = await patch(body, 'Playlist details saved.')
      if (saved) onClose()
    } catch (err) {
      setBusy(false)
      setError(err instanceof Error ? err.message : 'Could not upload cover')
    }
  }

  async function applyBulkPrice() {
    const exclusiveCents =
      exclusivePrice.trim() === '' ? null : Math.round(Number(exclusivePrice) * 100)
    const ok = await patch(
      {
        price,
        ...(exclusivePrice.trim() === '' ? { exclusivePrice: null } : { exclusivePrice: Number(exclusivePrice) }),
      },
      'Prices updated across the playlist.'
    )
    if (ok) {
      setBeats(prev =>
        prev.map(beat => ({
          ...beat,
          price,
          exclusivePriceCents: beat.exclusiveSold ? beat.exclusivePriceCents : exclusiveCents,
        }))
      )
    }
  }

  async function removeBeat(beatId: string) {
    if (await patch({ removeBeatId: beatId }, 'Beat removed from the playlist (not deleted).')) {
      setBeats(prev => prev.filter(b => b.id !== beatId))
    }
  }

  async function addBeat(beat: ShapedBeat) {
    if (beats.length >= MAX_BEATS_PER_PLAYLIST) {
      setError(`Playlist is full (max ${MAX_BEATS_PER_PLAYLIST} beats)`)
      return
    }
    if (await patch({ addBeatIds: [beat.id] }, 'Beat added to the playlist.')) {
      setBeats(prev => [...prev, beat])
    }
  }

  async function move(beatId: string, direction: -1 | 1) {
    const index = beats.findIndex(b => b.id === beatId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= beats.length) return
    const prev = beats
    const next = [...beats]
    ;[next[index], next[target]] = [next[target], next[index]]
    setBeats(next)
    const ok = await patch({ positions: next.map((b, i) => ({ beatId: b.id, position: i })) })
    if (!ok) setBeats(prev)
  }

  async function deletePlaylist() {
    if (!window.confirm('Delete this playlist? Its beats stay live in the feed but leave the playlist.')) return
    setBusy(true)
    try {
      const res = await fetch(`/api/playlists/${playlist.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error ?? 'Delete failed')
      }
      onChanged()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed')
      setBusy(false)
    }
  }

  const priceError =
    price > 0 && price * 100 < fees.minPaidPriceCents ? priceTooLowMessage(fees.minPaidPriceCents) : ''

  const exclusiveError = (value: string): string => {
    if (value.trim() === '') return ''
    const exclusive = Number(value)
    if (!Number.isFinite(exclusive) || exclusive * 100 < fees.minPaidPriceCents) {
      return priceTooLowMessage(fees.minPaidPriceCents)
    }
    if (exclusive > MAX_PRICE_DOLLARS) return `Exclusive price must be at most $${MAX_PRICE_DOLLARS}`
    if (exclusive <= price) return 'Exclusive price must be greater than the non-exclusive price'
    return ''
  }

  const artworkPreviewUrl = artMode === 'file' ? artPreview : artMode === 'keep' ? playlist.artUrl : null
  const artworkPresetId = artMode === 'keep' ? playlist.artPreset : artMode === 'preset' ? artPreset : null
  const canClearCover = artMode === 'file' || Boolean(playlist.artUrl || playlist.artPreset)
  const isFull = beats.length >= MAX_BEATS_PER_PLAYLIST
  const availableBeats = allBeats.filter(
    beat =>
      !beats.some(b => b.id === beat.id) &&
      (!beat.playlistId || beat.playlistId === playlist.id),
  )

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

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-scrim p-4 pb-24 lg:pb-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Edit playlist"
        className="flex max-h-[calc(100dvh-8rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border bg-surface outline-none lg:max-h-[85vh]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4 sm:px-6">
          <h2 className="truncate text-xl font-black">Edit playlist</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface-2"
          >
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {error && <p className="mb-4 rounded-xl border border-error/30 bg-error/10 px-3 py-2 text-sm font-semibold text-error" role="alert">{error}</p>}
          {info && <p className="mb-4 rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-sm font-semibold text-success" role="status">{info}</p>}
          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-4">
              <label className="text-xs font-bold text-muted-foreground">
                Title
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  className="input mt-2"
                  maxLength={80}
                  disabled={busy}
                />
              </label>
              <label className="text-xs font-bold text-muted-foreground">
                Description
                <textarea
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="input mt-2 min-h-20 resize-y"
                  maxLength={280}
                  placeholder="Optional short description"
                  disabled={busy}
                />
              </label>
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
                  Private playlists are hidden from your public profile. Their beats keep their own visibility.
                </p>
              </div>
            </div>

            <div>
              <ArtworkSlot
                file={artFile}
                onFile={handleArtworkFile}
                previewUrl={artworkPreviewUrl}
                onClearFile={clearArtwork}
                presetId={artworkPresetId}
                onPreset={handleArtworkPreset}
                allowClear={canClearCover}
              />
              {(artMode === 'keep' && (playlist.artUrl || playlist.artPreset)) || artMode === 'clear' || artMode === 'preset' || artMode === 'file' ? (
                <button
                  type="button"
                  onClick={clearArtwork}
                  className="mt-2 inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-bold text-muted-foreground underline hover:bg-surface-2 hover:text-foreground"
                >
                  Remove custom cover
                </button>
              ) : null}
              {artMode === 'file' && (
                <p className="mt-2 text-[11px] text-muted-foreground">Cover uploads when you press Save details & cover.</p>
              )}
            </div>
          </div>

          {/* bulk price */}
          <div className="mt-5 rounded-2xl border border-border bg-surface-2/50 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Bulk price change
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-xs font-bold text-muted-foreground">
                Non-exclusive (all beats)
                <input
                  aria-label="Playlist bulk non-exclusive price"
                  type="number"
                  min="0"
                  max={MAX_PRICE_DOLLARS}
                  step="5"
                  value={price}
                  onChange={e => setPrice(Number(e.target.value))}
                  disabled={busy}
                  className="input mt-2 w-24 px-2 py-1.5"
                />
              </label>
              <label className="text-xs font-bold text-muted-foreground">
                Exclusive (all beats, optional)
                <input
                  aria-label="Playlist bulk exclusive price"
                  type="number"
                  min="0.5"
                  max={MAX_PRICE_DOLLARS}
                  step="0.01"
                  value={exclusivePrice}
                  onChange={e => setExclusivePrice(e.target.value)}
                  disabled={busy}
                  className="input mt-2 w-28 px-2 py-1.5"
                />
              </label>
              <button
                onClick={() => void applyBulkPrice()}
                disabled={busy || !!priceError || !!exclusiveError(exclusivePrice)}
                className="rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-40"
              >
                Apply to all
              </button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Same rules as single-beat pricing. Beats whose exclusive has sold keep their exclusive price.
            </p>
            <p className="mt-1 text-[11px] font-semibold text-brand">
              <EarningsPreview amountCents={price * 100} feePercent={fees.feePercent} />
            </p>
            {priceError && <p className="mt-1 text-xs font-semibold text-error">{priceError}</p>}
            {exclusiveError(exclusivePrice) && (
              <p className="mt-1 text-xs font-semibold text-error">
                {exclusiveError(exclusivePrice)}
              </p>
            )}
          </div>

          {/* beats */}
          <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Beats · {beats.length}/{MAX_BEATS_PER_PLAYLIST}
          </h3>
          <div className="mt-2 flex flex-col gap-2">
            {beats.map((beat, index) => (
              <div
                key={beat.id}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-2/50 p-2.5"
              >
                <div className="flex flex-col gap-1">
                  <button
                    onClick={() => void move(beat.id, -1)}
                    disabled={busy || index === 0}
                    aria-label={`Move ${beat.title} up`}
                    className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    onClick={() => void move(beat.id, 1)}
                    disabled={busy || index === beats.length - 1}
                    aria-label={`Move ${beat.title} down`}
                    className="grid size-8 place-items-center rounded-lg border border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground disabled:opacity-30"
                  >
                    <ArrowDown size={15} />
                  </button>
                </div>
                <span className="w-5 text-center text-xs font-black tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
                {beat.artUrl ? (
                  <img src={beat.artUrl} alt="" className="size-9 rounded-lg object-cover" />
                ) : playlist.artUrl ? (
                  <img src={playlist.artUrl} alt="" className="size-9 rounded-lg object-cover" />
                ) : (
                  <div className="size-9 rounded-lg bg-surface-2" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-black">{beat.title}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {beat.price === 0 ? 'FREE' : `$${beat.price}`}
                    {beat.exclusivePriceCents !== null &&
                      ` · exclusive ${formatMoney(beat.exclusivePriceCents)}`}
                    {beat.exclusiveSold && ' · exclusive sold'}
                    {beat.visibility === 'PRIVATE' && ' · Private'}
                  </p>
                </div>
                <button
                  onClick={() => void removeBeat(beat.id)}
                  disabled={busy}
                  aria-label={`Remove ${beat.title} from playlist`}
                  className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 hover:text-error disabled:opacity-40"
                  title="Remove from playlist (beat is not deleted)"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {beats.length === 0 && (
              <p className="text-center text-xs text-muted-foreground/60">Playlist is empty — add beats below.</p>
            )}
          </div>

          {isFull && (
            <p className="mt-3 rounded-xl border border-border bg-surface-2/40 px-3 py-2 text-xs text-muted-foreground">
              Playlist is full ({beats.length}/{MAX_BEATS_PER_PLAYLIST}). Remove a beat to add another.
            </p>
          )}

          {!isFull && availableBeats.length > 0 && (
            <div className="mt-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Add beats from your library
              </h3>
              <div className="mt-2 flex max-h-48 flex-col gap-2 overflow-y-auto pr-1">
                {availableBeats.map(beat => (
                  <div
                    key={beat.id}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-surface-2/40 p-2.5"
                  >
                    {beat.artUrl ? (
                      <img src={beat.artUrl} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="size-9 shrink-0 rounded-lg bg-surface-2" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-black">{beat.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {beat.price === 0 ? 'FREE' : `$${beat.price}`} · {beat.visibility === 'PRIVATE' ? 'Private' : 'Public'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void addBeat(beat)}
                      disabled={busy || isFull}
                      aria-label={`Add ${beat.title} to playlist`}
                      className="flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[10px] font-black hover:bg-surface-2 disabled:opacity-40"
                    >
                      <Plus size={12} /> ADD
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 sm:px-6">
          <button
            onClick={() => void deletePlaylist()}
            disabled={busy}
            className="flex items-center gap-2 rounded-xl border border-error/40 px-3 py-2 text-xs font-black text-error hover:bg-error/10 disabled:opacity-40"
          >
            <Trash2 size={13} /> Delete playlist
          </button>
          <div className="flex items-center gap-2">
            {busy && <Loader2 size={16} className="animate-spin text-muted-foreground" />}
            <button
              type="button"
              onClick={() => void saveDetails()}
              disabled={busy || !title.trim()}
              className="rounded-xl bg-brand px-3 py-2 text-xs font-black text-brand-foreground disabled:opacity-40"
            >
              Save details & cover
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
