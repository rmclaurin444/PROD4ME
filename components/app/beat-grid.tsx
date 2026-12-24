'use client'

import { useState } from 'react'
import { ListMusic, Pencil, Play, Trash2 } from 'lucide-react'
import { formatCount } from '@/components/app/data'
import type { ShapedBeat } from '@/lib/beats'
import { BeatCover } from './beat-cover'

/**
 * TikTok-style beat grid: 3 columns on every screen size, 2px gaps, 3:4
 * cover tiles in newest-first order, stream count bottom-left, status
 * badges top-right. Tapping a tile calls onOpenBeat (owner: preview +
 * insights overlay; visitor: the beat in the normal feed).
 *
 * Owner-only delete: when onDeleteBeat is provided, each tile gets a delete
 * control (top-left) — confirms first, then calls onDeleteBeat. It sits
 * OUTSIDE the tile's open button (no nested buttons) and stops propagation.
 */
export function BeatGrid({
  beats,
  onOpenBeat,
  /** beat ids that belong to a playlist — shows the playlist badge (owner grid only) */
  inPlaylistIds,
  emptyState,
  onDeleteBeat,
  onEditBeat,
}: {
  beats: ShapedBeat[]
  onOpenBeat: (beatId: string) => void
  inPlaylistIds?: Set<string>
  emptyState?: React.ReactNode
  onDeleteBeat?: (beat: ShapedBeat) => Promise<void>
  onEditBeat?: (beat: ShapedBeat) => void
}) {
  const [deletingId, setDeletingId] = useState<string | null>(null)

  if (beats.length === 0) {
    return <>{emptyState ?? null}</>
  }

  return (
    <div className="grid grid-cols-3 gap-0.5">
      {beats.map(beat => (
        <div key={beat.id} className="group relative aspect-[3/4] overflow-hidden bg-surface-2">
          <button
            onClick={() => onOpenBeat(beat.id)}
            aria-label={`Open ${beat.title}`}
            className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#facc15]"
          >
            <BeatCover
              artUrl={beat.artUrl}
              artPreset={beat.artPreset}
              title={beat.title}
              variant="tile"
              className="absolute inset-0 transition group-hover:scale-[1.02]"
            />

            {/* dark gradient at the bottom for the counter */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />

            {/* stream count bottom-left */}
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1 text-[10px] font-black text-white">
              <Play size={9} fill="currentColor" /> {formatCount(beat.streams)}
            </span>
          </button>

          {/* badges top-right */}
          <div className="pointer-events-none absolute right-1 top-1 flex flex-col items-end gap-1">
            {beat.price === 0 && (
              <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-black text-white backdrop-blur">
                Free
              </span>
            )}
            {beat.exclusiveSold && (
              <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-black text-white backdrop-blur">
                Exclusive sold
              </span>
            )}
            {beat.visibility === 'PRIVATE' && (
              <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[9px] font-black text-white backdrop-blur">
                Private
              </span>
            )}
            {inPlaylistIds?.has(beat.id) && (
              <span
                title="In a playlist"
                className="grid size-5 place-items-center rounded-md bg-black/60 text-white backdrop-blur"
              >
                <ListMusic size={11} />
              </span>
            )}
          </div>

          {/* owner edit/delete — persistent, always visible */}
          {(onEditBeat || onDeleteBeat) && (
            <div className="absolute left-1 top-1 z-10 flex max-w-[calc(100%-0.5rem)] flex-wrap gap-1">
              {onEditBeat && (
                <button
                  onClick={e => {
                    e.stopPropagation()
                    onEditBeat(beat)
                  }}
                  aria-label={`Edit ${beat.title}`}
                  title="Edit beat"
                  className="inline-flex size-6 items-center justify-center rounded-md bg-black/60 text-white backdrop-blur transition hover:text-brand disabled:opacity-50"
                >
                  <Pencil size={11} />
                </button>
              )}
              {onDeleteBeat && (
                <button
                  onClick={async e => {
                    e.stopPropagation()
                    if (!window.confirm(`Delete "${beat.title}" permanently? This also removes its audio and artwork from storage.`)) return
                    setDeletingId(beat.id)
                    try {
                      await onDeleteBeat(beat)
                    } finally {
                      setDeletingId(null)
                    }
                  }}
                  disabled={deletingId === beat.id}
                  aria-label={`Delete ${beat.title}`}
                  title="Delete beat"
                  className="inline-flex size-6 items-center justify-center rounded-md bg-black/60 text-white backdrop-blur transition hover:text-error disabled:opacity-50"
                >
                  {deletingId === beat.id ? (
                    <span className="text-[8px] font-black">…</span>
                  ) : (
                    <Trash2 size={11} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
