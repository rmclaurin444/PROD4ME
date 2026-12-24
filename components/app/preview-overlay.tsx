'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { BarChart3, X } from 'lucide-react'
import { FeedScroller } from './feed-scroller'
import { InsightsPanel } from './insights-panel'
import type { ShapedBeat } from '@/lib/beats'

/**
 * Full-screen beat overlay rendered over a profile. The profile stays mounted
 * underneath (its tab/scroll position is preserved). Owner mode is the inert
 * Preview with Insights; visitor mode renders interactive Feed cards supplied
 * by the shell. Esc / close / browser Back returns to the profile.
 */
export function PreviewOverlay({
  beats,
  index,
  onIndexChange,
  onClose,
  mode = 'owner',
  onEditPrice,
  renderSlide,
}: {
  beats: ShapedBeat[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
  mode?: 'owner' | 'visitor'
  onEditPrice?: (beat: ShapedBeat) => void
  renderSlide: (beat: ShapedBeat, index: number, active: boolean) => ReactNode
}) {
  const [sheetOpen, setSheetOpen] = useState(false)
  const beat = beats[index] ?? null
  const isOwner = mode === 'owner'

  const next = useCallback(() => {
    onIndexChange(Math.min(index + 1, beats.length - 1))
  }, [beats.length, index, onIndexChange])
  const prev = useCallback(() => {
    onIndexChange(Math.max(index - 1, 0))
  }, [index, onIndexChange])

  useEffect(() => {
    setSheetOpen(false)
  }, [beat?.id])

  // arrow keys + Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowDown') next()
      else if (e.key === 'ArrowUp') prev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, onClose])

  const slides = beats.map((b, i) => renderSlide(b, i, i === index))

  if (!beat) return null

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-background md:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label={isOwner ? 'Beat preview' : 'Beat player'}
    >
      <div className="flex shrink-0 items-center justify-between px-4 py-3 md:absolute md:inset-x-0 md:top-0 md:z-30">
        <span className="rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-black text-white backdrop-blur">
          {isOwner ? 'Preview' : 'Beat'}
        </span>
        <div className="flex items-center gap-2">
          {isOwner && (
            <button
              type="button"
              onClick={() => setSheetOpen(open => !open)}
              aria-expanded={sheetOpen}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-black text-white backdrop-blur transition hover:bg-black/50 md:hidden"
            >
              <BarChart3 size={13} /> Insights
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close preview"
            className="grid size-9 place-items-center rounded-full border border-white/15 bg-black/30 text-white backdrop-blur transition hover:bg-black/50"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 min-w-0 flex-1">
        <FeedScroller
          items={slides}
          index={index}
          onIndexChange={onIndexChange}
          ariaLabel={isOwner ? 'Owner beat preview' : 'Profile beat player'}
        />
      </div>

      {isOwner && (
        <InsightsPanel
          beatId={beat.id}
          beatTitle={beat.title}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onEditPrice={() => onEditPrice?.(beat)}
        />
      )}
    </div>
  )
}
