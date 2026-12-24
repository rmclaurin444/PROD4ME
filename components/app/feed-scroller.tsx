'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'

/**
 * Vertical, TikTok-style feed pager built on native CSS scroll-snap.
 *
 * - One slide fills the scroller; each swipe / wheel gesture snaps one card.
 * - Scroll position is the source of truth; `index` stays controlled by the
 *   parent so like counts, audio, tracking and deep links keep pointing at the
 *   visible card. External index changes (arrows, keys, refresh, deep link)
 *   scroll the matching slide into view.
 */
export function FeedScroller({
  items,
  index,
  onIndexChange,
  chrome,
  className = '',
  onRefresh,
  canPullToRefresh = false,
  ariaLabel = 'Beat feed',
}: {
  items: ReactNode[]
  /** Active slide index (0-based). */
  index: number
  onIndexChange: (index: number) => void
  /** Fixed overlay UI (tabs, refresh, tag chip) that does not scroll. */
  chrome?: ReactNode
  className?: string
  onRefresh?: () => void
  canPullToRefresh?: boolean
  ariaLabel?: string
}) {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const reportedRef = useRef(index)
  const mountedRef = useRef(false)
  const ignoreUntilRef = useRef(0)
  const scrollTimerRef = useRef<number | null>(null)
  const [pullReady, setPullReady] = useState(false)
  const pullStartRef = useRef<{ y: number } | null>(null)

  const count = items.length
  const clampedIndex = Math.max(0, Math.min(index, Math.max(0, count - 1)))

  // Bring the requested slide into view whenever the parent moves `index`
  // from outside (buttons, keyboard, refresh/reset, deep link, pagination).
  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !el.clientHeight || count === 0) return
    const target = clampedIndex
    if (mountedRef.current && reportedRef.current === target) return

    const previous = reportedRef.current
    reportedRef.current = target
    const distance = Math.abs(target - previous)
    const instant = !mountedRef.current || distance > 1
    mountedRef.current = true

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const smooth = !instant && !reduceMotion
    ignoreUntilRef.current = Date.now() + (smooth ? 650 : 120)
    el.scrollTo({
      top: target * el.clientHeight,
      behavior: smooth ? 'smooth' : 'auto',
    })
  }, [clampedIndex, count])

  // Reset to slide 0 instantly when the list is replaced while already at 0
  // (e.g. tag/mode refresh) so a previous lower scroll offset cannot linger.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el || count === 0 || clampedIndex !== 0) return
    if (!mountedRef.current) return
    if (el.scrollTop > el.clientHeight * 0.5) {
      ignoreUntilRef.current = Date.now() + 120
      el.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [count, clampedIndex])

  const handleScroll = () => {
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current)
    scrollTimerRef.current = window.setTimeout(() => {
      if (Date.now() < ignoreUntilRef.current) return
      const el = scrollerRef.current
      if (!el || !el.clientHeight || count === 0) return
      const next = Math.max(
        0,
        Math.min(count - 1, Math.round(el.scrollTop / el.clientHeight)),
      )
      if (next !== reportedRef.current) {
        reportedRef.current = next
        onIndexChange(next)
      }
    }, 90)
  }

  // Clear any pending scroll-idle timer on unmount.
  useEffect(
    () => () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current)
    },
    [],
  )

  const handleTouchStart = (e: React.TouchEvent) => {
    // A user touch overrides any programmatic-scroll guard.
    ignoreUntilRef.current = 0
    if (!onRefresh || !canPullToRefresh || index !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('button, a, input, textarea, select, [role="dialog"], [data-waveform]')) return
    const el = scrollerRef.current
    if (!el || el.scrollTop > 0) return
    pullStartRef.current = { y: e.touches[0]?.clientY ?? 0 }
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = pullStartRef.current
    if (!start) return
    const dy = (e.touches[0]?.clientY ?? 0) - start.y
    setPullReady(dy > 80)
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = pullStartRef.current
    pullStartRef.current = null
    if (!start) {
      setPullReady(false)
      return
    }
    const dy = (e.changedTouches[0]?.clientY ?? 0) - start.y
    const wasReady = pullReady && dy > 80
    setPullReady(false)
    if (wasReady) onRefresh?.()
  }

  const handleTouchCancel = () => {
    pullStartRef.current = null
    setPullReady(false)
  }

  return (
    <div className={`relative h-full min-h-0 w-full overflow-hidden bg-black ${className}`}>
      {chrome}

      {pullReady && (
        <div className="pointer-events-none absolute inset-x-0 top-[164px] z-40 flex justify-center md:top-16">
          <span className="flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1.5 text-xs font-black text-white backdrop-blur">
            <RotateCw size={12} /> Release to refresh
          </span>
        </div>
      )}

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onPointerDown={() => {
          ignoreUntilRef.current = 0
        }}
        onWheel={() => {
          ignoreUntilRef.current = 0
        }}
        className="feed-scroller h-full w-full overflow-y-auto overflow-x-hidden overscroll-y-contain outline-none focus:outline focus:outline-2 focus:outline-offset-[-2px] focus:outline-brand"
        role="region"
        aria-label={ariaLabel}
        tabIndex={-1}
        data-dialog-focus-fallback
      >
        {items.map((item, i) => (
          <div
            key={i}
            data-feed-slide
            data-feed-index={i}
            className="feed-slide"
          >
            {item}
          </div>
        ))}
      </div>
    </div>
  )
}
