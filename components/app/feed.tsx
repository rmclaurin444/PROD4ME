'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bookmark, ChevronLeft, ChevronRight, Heart, MessageCircle, MoreHorizontal, Play, Plus, RotateCw, Share2, Volume2, VolumeX, X } from 'lucide-react'
import { Avatar, TagPills } from '@/components/app/ui'
import { formatCount } from '@/components/app/data'
import { BeatCover } from '@/components/app/beat-cover'
import { Waveform } from '@/components/app/waveform'
import { computePeaksFromBuffer } from '@/lib/upload-client'
import { trackEvent } from '@/lib/recommendations/track'
import { copyTextToClipboard } from '@/lib/clipboard'
import { LISTEN_MIN_SECONDS, LISTEN_PCT_BUCKET_SIZE, REPLAY_MAX_PER_VIEW, REPLAY_WRAP_EPSILON_SECONDS } from '@/lib/recommendations/constants'
import { formatMoney } from '@/lib/money'
import { STUDIO_ENABLED } from '@/lib/studio/flags'
import { NOT_ACCEPTING_PAYMENTS_NOTE } from '@/components/app/purchase-modal'

const peaksCache = new Map<string, number[]>()

function ActionButton({
  label,
  count,
  onClick,
  active,
  activeClass,
  children,
}: {
  label: string
  count: number
  onClick: () => void
  active?: boolean
  activeClass?: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      // axe label-content-name-mismatch: the accessible name must include the
      // visible count text rendered below the icon
      aria-label={`${label}, ${formatCount(count)}`}
      aria-pressed={active}
      className="group flex flex-col items-center gap-1"
    >
      <span
        className={`grid size-11 place-items-center rounded-full bg-black/40 backdrop-blur transition group-active:scale-90 md:size-12 ${
          active && activeClass ? activeClass : 'text-white'
        }`}
      >
        {children}
      </span>
      <span className="text-[11px] font-bold tabular-nums text-white/90">
        {formatCount(count)}
      </span>
    </button>
  )
}

/** Shared feed chrome rendered once over the snap scroller (does not scroll
 *  with the cards): For You / Following tabs, refresh and tag chip. */
export function FeedChrome({
  feedMode,
  onModeChange,
  hasNewFollowing = false,
  tag,
  onClear,
  onRefresh,
  refreshing = false,
}: {
  feedMode?: 'foryou' | 'following'
  onModeChange?: (mode: 'foryou' | 'following') => void
  hasNewFollowing?: boolean
  tag?: string | null
  onClear?: () => void
  onRefresh?: () => void
  refreshing?: boolean
}) {
  return (
    <>
      {onRefresh && (
        <button
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh feed"
          title="Refresh feed"
          className="absolute left-3 top-[74px] z-30 flex min-h-10 items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-3 py-2 text-[11px] font-black text-white backdrop-blur transition disabled:opacity-60 md:left-auto md:right-5 md:top-20 md:text-xs"
        >
          <RotateCw size={13} className={refreshing ? 'animate-spin' : ''} />
          <span>{refreshing ? 'Refreshing…' : 'Refresh feed'}</span>
        </button>
      )}

      {onModeChange && feedMode && !tag && (
        <div className="absolute left-1/2 top-[120px] z-30 flex -translate-x-1/2 items-center gap-6 md:top-5">
          {(['following', 'foryou'] as const).map(mode => (
            <button
              key={mode}
              onClick={() => onModeChange(mode)}
              aria-pressed={feedMode === mode}
              className="relative flex items-center gap-1.5 pb-1 text-sm text-white/80 transition hover:text-white"
              style={{ textShadow: '0 1px 3px rgba(0,0,0,.8)' }}
            >
              {mode === 'following' ? 'Following' : 'For You'}
              {mode === 'following' && hasNewFollowing && (
                <span className="size-2 rounded-full bg-brand" />
              )}
              <span
                className={`absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-white transition-opacity ${
                  feedMode === mode ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </button>
          ))}
        </div>
      )}

      {tag && (
        <div className="absolute left-3 top-[120px] z-30 flex items-center gap-2 rounded-full border border-white/15 bg-black/60 px-3 py-2 text-sm font-black text-white backdrop-blur md:left-5 md:top-20">
          #{tag.replaceAll(' ', '')}
          {onClear && (
            <button
              onClick={onClear}
              aria-label="Back to all beats"
              className="grid size-6 place-items-center rounded-full hover:bg-white/15"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Feed({
  beat,
  onTag,
  saved,
  onSave,
  saveCount,
  liked,
  onLike,
  likeCount,
  commentCount,
  onComment,
  shareCount,
  onShare,
  onShareMessage,
  onInstagramStory,
  onOffer,
  onBuy,
  owned,
  onNext,
  onPrev,
  currentIndex,
  totalCount,
  hasNext,
  detailHref,
  isArtist,
  isProducer = false,
  emailUnverified = false,
  onResendVerification,
  resendingVerification = false,
  onPoster,
  feedMode = 'foryou',
  followedProducerIds,
  onFollowProducer,
  onNotInterested,
  isOwnBeat = false,
  isNewBeat = false,
  previewMode = false,
  trackEngagement = true,
  /** True only for the card currently snapped into view. Gates audio, video,
   *  peak fetching and engagement tracking so off-screen cards stay idle. */
  active = true,
  onPlaybackChange,
  paused = false,
}: {
  beat: any
  onTag: (tag: string) => void
  saved: boolean
  onSave: () => void
  saveCount: number
  liked: boolean
  onLike: () => void
  likeCount: number
  commentCount: number
  onComment: () => void
  shareCount: number
  onShare: () => void
  /** opens the "Send in a message" picker (Prompt 9) */
  onShareMessage?: () => void
  /** opens the Instagram Story video share flow */
  onInstagramStory?: () => void
  onOffer: () => void
  onBuy: () => void
  owned: ('NON_EXCLUSIVE' | 'EXCLUSIVE')[]
  onNext: () => void
  onPrev?: () => void
  currentIndex?: number
  totalCount?: number
  hasNext?: boolean
  detailHref?: string
  isArtist: boolean
  isProducer?: boolean
  emailUnverified?: boolean
  onResendVerification?: () => void
  resendingVerification?: boolean
  onPoster: (producer: { producerId: string }) => void
  feedMode?: 'foryou' | 'following'
  followedProducerIds?: string[]
  onFollowProducer?: (producerId: string) => void
  onNotInterested?: () => void
  isOwnBeat?: boolean
  isNewBeat?: boolean
  previewMode?: boolean
  trackEngagement?: boolean
  active?: boolean
  /** Reports whether this card's audio is actively playing (for stream timing). */
  onPlaybackChange?: (beatId: string, playing: boolean) => void
  /** Temporarily pause/restore playback (e.g. while a purchase modal is open). */
  paused?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [shareMenuOpen, setShareMenuOpen] = useState(false)
  const [beatMenuOpen, setBeatMenuOpen] = useState(false)
  const shareMenuRef = useRef<HTMLDivElement>(null)
  const beatMenuRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  // Popovers close on Escape (returning focus to their trigger) and on any
  // pointer down outside them — including the fixed feed chrome that sits
  // above the card's own backdrop.
  useEffect(() => {
    if (!shareMenuOpen && !beatMenuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (shareMenuOpen) {
        setShareMenuOpen(false)
        shareMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
      }
      if (beatMenuOpen) {
        setBeatMenuOpen(false)
        beatMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
      }
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (shareMenuOpen && shareMenuRef.current && !shareMenuRef.current.contains(target)) {
        setShareMenuOpen(false)
      }
      if (beatMenuOpen && beatMenuRef.current && !beatMenuRef.current.contains(target)) {
        setBeatMenuOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [shareMenuOpen, beatMenuOpen])

  const audioRef = useRef<HTMLAudioElement>(null)
  const [soundOn, setSoundOn] = useState(false)
  const [audioFailed, setAudioFailed] = useState(false)
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [fallbackPeaks, setFallbackPeaks] = useState<number[] | null>(null)
  const onPlaybackChangeRef = useRef(onPlaybackChange)
  const pausedRef = useRef(paused)
  const resumeAfterPauseRef = useRef(false)

  useEffect(() => {
    onPlaybackChangeRef.current = onPlaybackChange
  }, [onPlaybackChange])

  useEffect(() => {
    pausedRef.current = paused
  }, [paused])

  // engagement tracking state — reset once per beat view (each play cycle)
  const firedListen = useRef(false)
  const firedPlay50 = useRef(false)
  const firedPlayComplete = useRef(false)
  const replayCount = useRef(0)
  const lastPlaybackTime = useRef(0)

  useEffect(() => {
    const a = audioRef.current
    setAudioPlaying(false)
    setAudioFailed(Boolean(a?.error))
    setBeatMenuOpen(false)
    setCurrentTime(0)
    setDuration(0)
    setFallbackPeaks(null)
    firedListen.current = false
    firedPlay50.current = false
    firedPlayComplete.current = false
    replayCount.current = 0
    lastPlaybackTime.current = 0

    if (!a) return
    if (!active) {
      resumeAfterPauseRef.current = false
      a.pause()
      a.currentTime = 0
      setSoundOn(false)
      return
    }
    if (pausedRef.current) {
      // The purchase dialog was already open when this card mounted; start
      // after it closes instead of playing behind it.
      resumeAfterPauseRef.current = true
      return
    }

    let cancelled = false

    // Try sound-on autoplay first; browsers block unmuted autoplay until the
    // user has interacted with the page, so fall back to muted TikTok-style
    // autoplay when rejected.
    a.muted = false
    a.currentTime = 0
    a
      .play()
      .then(() => {
        if (!cancelled) setSoundOn(true)
      })
      .catch(() => {
        if (a.error) setAudioFailed(true)
        a.muted = true
        a.play()
          .then(() => {
            if (!cancelled) setSoundOn(false)
          })
          .catch(() => {
            if (a.error) setAudioFailed(true)
          })
        if (!cancelled) setSoundOn(false)
      })

    if (!beat.peaks && beat.audioUrl) {
      const cached = peaksCache.get(beat.id)
      if (cached) {
        setFallbackPeaks(cached)
      } else {
        fetch(beat.audioUrl)
          .then(res => res.arrayBuffer())
          .then(buf => computePeaksFromBuffer(buf))
          .then(peaks => {
            if (peaks && !cancelled) {
              peaksCache.set(beat.id, peaks)
              setFallbackPeaks(peaks)
            }
          })
          .catch(() => {})
      }
    }

    return () => {
      cancelled = true
      a.pause()
    }
  }, [beat.id, active, beat.peaks, beat.audioUrl])

  // Purchase dialog: pause immediately while open, then restore playback from
  // the same position/sound state only if the card was actively playing.
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    if (!active) {
      resumeAfterPauseRef.current = false
      delete a.dataset.p4mSuspended
      return
    }
    if (paused) {
      if (!a.paused || a.ended) {
        resumeAfterPauseRef.current = true
        a.dataset.p4mSuspended = '1'
        a.pause()
      }
      return
    }
    if (!resumeAfterPauseRef.current) return
    resumeAfterPauseRef.current = false
    delete a.dataset.p4mSuspended
    // A modal close handler can resume playback synchronously inside the user
    // gesture (preserving unmuted state); avoid starting it a second time.
    if (!a.paused) return
    if (!beat.audioUrl || a.error) return
    const wasMuted = a.muted
    a.play()
      .then(() => setSoundOn(!wasMuted))
      .catch(() => {
        if (a.error) {
          setAudioFailed(true)
          return
        }
        // Only fall back to muted if a non-gesture state change is blocked.
        a.muted = true
        a.play()
          .then(() => setSoundOn(false))
          .catch(() => {})
      })
  }, [active, beat.audioUrl, paused])

  const audioIsPlaying = Boolean(
    active && !paused && audioPlaying && !audioFailed && beat.audioUrl && !previewMode
  )

  useEffect(() => {
    onPlaybackChangeRef.current?.(beat.id, audioIsPlaying)
  }, [beat.id, audioIsPlaying])

  useEffect(() => {
    const id = beat.id
    return () => {
      onPlaybackChangeRef.current?.(id, false)
    }
  }, [beat.id])

  const toggleSound = () => {
    const a = audioRef.current
    if (!a || !active) return
    if (soundOn) {
      a.pause()
      setSoundOn(false)
    } else {
      a.muted = false
      a
        .play()
        .then(() => setSoundOn(true))
        .catch(() => {})
    }
  }

  const seek = (fraction: number) => {
    const a = audioRef.current
    if (!a || audioFailed) return
    const d = a.duration
    if (!Number.isFinite(d) || d <= 0) return
    a.currentTime = fraction * d
    lastPlaybackTime.current = a.currentTime
    setCurrentTime(a.currentTime)
  }

  // ---- visible navigation controls: desktop only; mobile uses native swipe --
  const nextBtnRef = useRef<HTMLButtonElement>(null)
  const prevBtnRef = useRef<HTMLButtonElement>(null)
  const lastNavRef = useRef<'next' | 'prev' | null>(null)
  const goNext = () => {
    lastNavRef.current = 'next'
    onNext()
  }
  const goPrev = () => {
    lastNavRef.current = 'prev'
    onPrev?.()
  }
  useEffect(() => {
    const last = lastNavRef.current
    lastNavRef.current = null
    if (!last) return
    if (document.activeElement && document.activeElement !== document.body) return
    ;(last === 'next' ? nextBtnRef.current : prevBtnRef.current)?.focus()
  }, [beat.id])
  const showNav =
    typeof currentIndex === 'number' && (typeof totalCount !== 'number' || totalCount > 1)
  const hasPrev = currentIndex === undefined || currentIndex > 0
  const nextEnabled =
    typeof hasNext === 'boolean'
      ? hasNext
      : currentIndex === undefined || totalCount === undefined || currentIndex < totalCount - 1

  // ---- double-tap (or double-click) to like, TikTok-style ------------------
  // Native scroll handles vertical movement; this only reacts to a tap that
  // barely moved, so scrolling never accidentally likes.
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null)
  const suppressDblClickRef = useRef(false)
  const burstTimerRef = useRef<number | null>(null)
  const [heartBurst, setHeartBurst] = useState<{ x: number; y: number; key: number } | null>(null)

  const isGestureIgnoredTarget = (target: HTMLElement) =>
    Boolean(target.closest('button, a, input, textarea, select, [role="dialog"], [data-waveform]'))

  const handleCardDoubleTap = (x: number, y: number) => {
    if (previewMode) return
    if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current)
    setHeartBurst({ x, y, key: Date.now() })
    burstTimerRef.current = window.setTimeout(() => setHeartBurst(null), 700)
    if (!liked) onLike()
  }

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (suppressDblClickRef.current) {
      suppressDblClickRef.current = false
      return
    }
    if (isGestureIgnoredTarget(e.target as HTMLElement)) return
    handleCardDoubleTap(e.clientX, e.clientY)
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement
    if (isGestureIgnoredTarget(target)) return
    touchStart.current = { x: e.touches[0]?.clientX ?? 0, y: e.touches[0]?.clientY ?? 0 }
  }
  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    if (!start) return
    const dx = Math.abs((e.changedTouches[0]?.clientX ?? 0) - start.x)
    const dy = Math.abs((e.changedTouches[0]?.clientY ?? 0) - start.y)
    if (dx >= 15 || dy >= 15) {
      lastTapRef.current = null
      return
    }
    const x = e.changedTouches[0]?.clientX ?? 0
    const y = e.changedTouches[0]?.clientY ?? 0
    const now = Date.now()
    const last = lastTapRef.current
    if (last && now - last.time < 300) {
      lastTapRef.current = null
      suppressDblClickRef.current = true
      setTimeout(() => {
        suppressDblClickRef.current = false
      }, 400)
      handleCardDoubleTap(x, y)
    } else {
      lastTapRef.current = { time: now, x, y }
    }
  }

  /** Playback-based engagement. The audio element is `loop`, so `ended` never
   *  fires; completion is detected as playback approaching full duration,
   *  once per view. LISTEN fires once per view after a few seconds of
   *  playback; PLAY_50 likewise fires once per view when half is heard; REPLAY
   *  fires on each loop wrap (capped per view). Suppressed in preview mode. */
  const handleAudioTimeUpdate = () => {
    if (!active) return
    const a = audioRef.current
    const d = a?.duration
    const t = a?.currentTime ?? 0
    setCurrentTime(t)

    if (previewMode || !trackEngagement || isOwnBeat) return
    if (!d || !Number.isFinite(d) || d <= 0) return
    const previousTime = lastPlaybackTime.current
    lastPlaybackTime.current = t
    if (
      previousTime >= d - REPLAY_WRAP_EPSILON_SECONDS &&
      t <= REPLAY_WRAP_EPSILON_SECONDS &&
      replayCount.current < REPLAY_MAX_PER_VIEW
    ) {
      replayCount.current += 1
      trackEvent(beat.id, 'REPLAY')
    }
    if (t >= LISTEN_MIN_SECONDS && !firedListen.current) {
      firedListen.current = true
      const rawPct = Math.min(100, Math.max(0, Math.round((t / d) * 100)))
      const listenPct = Math.min(
        100,
        Math.max(
          LISTEN_PCT_BUCKET_SIZE,
          Math.round(rawPct / LISTEN_PCT_BUCKET_SIZE) * LISTEN_PCT_BUCKET_SIZE,
        ),
      )
      trackEvent(beat.id, 'LISTEN', { listenPct })
    }
    if (t >= d / 2 && !firedPlay50.current) {
      firedPlay50.current = true
      trackEvent(beat.id, 'PLAY_50')
    }
    if (t >= d - 1 && !firedPlayComplete.current) {
      firedPlayComplete.current = true
      trackEvent(beat.id, 'PLAY_COMPLETE')
    }
  }

  const handleShare = async () => {
    if (previewMode) return
    const shareUrl = `${window.location.origin}/beats/${encodeURIComponent(beat.id)}`
    const shareData = {
      title: beat.title,
      text: `Check out ${beat.title} by ${beat.producer}`,
      url: shareUrl,
    }

    if (navigator.share) {
      try {
        await navigator.share(shareData)
        onShare()
        return
      } catch {
        return
      }
    }

    try {
      const copied = await copyTextToClipboard(shareUrl)
      if (!copied) return
      onShare()
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // leave the share count untouched if the clipboard write failed
    }
  }

  return (
    // ARTWORK OVERLAY: everything below sits on beat artwork with a dark
    // gradient scrim, so text, icons and controls keep hardcoded white/black
    // styling in BOTH modes (theme tokens would become unreadable on images).
    <div
      className="relative h-full w-full overflow-hidden bg-black text-white"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onDoubleClick={handleDoubleClick}
    >
      <audio
        ref={audioRef}
        src={beat.audioUrl}
        loop
        preload={active ? 'auto' : 'none'}
        onError={() => {
          setAudioFailed(true)
          setAudioPlaying(false)
        }}
        onPlay={() => setAudioPlaying(true)}
        onPlaying={() => setAudioPlaying(true)}
        onPause={() => setAudioPlaying(false)}
        onEmptied={() => setAudioPlaying(false)}
        onTimeUpdate={handleAudioTimeUpdate}
        onLoadedMetadata={() => setDuration(audioRef.current?.duration ?? 0)}
        onDurationChange={() => setDuration(audioRef.current?.duration ?? 0)}
      />

      <BeatCover
        artUrl={beat.artUrl}
        artPreset={beat.artPreset}
        title={beat.title}
        variant="feed"
        active={active}
        className="absolute inset-0"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/15" />

      {/* double-tap-to-like burst (pointer-events-none, fires where tapped) */}
      {heartBurst && (
        <div
          key={heartBurst.key}
          className="pointer-events-none absolute z-20"
          style={{ left: heartBurst.x, top: heartBurst.y }}
        >
          <Heart size={110} className="heart-burst text-error drop-shadow-lg" fill="currentColor" aria-hidden />
        </div>
      )}

      <div className="relative z-10 flex h-full flex-col justify-end px-4 pb-3 pt-20 md:px-12 md:pb-8 md:pt-28">
        <div className="flex min-h-0 items-end gap-3 md:gap-5">
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex min-w-0 items-center gap-3 md:mb-5">
              <div className="relative shrink-0">
                <Avatar
                  text={beat.avatar}
                  src={beat.avatarUrl}
                  size="size-10"
                  alt=""
                  className="ring-2 ring-white/25"
                />
                {/* TikTok-style follow badge on the avatar */}
                {onFollowProducer &&
                  !followedProducerIds?.includes(beat.producerId) &&
                  !isOwnBeat && (
                    <button
                      onClick={e => {
                        e.stopPropagation()
                        onFollowProducer(beat.producerId)
                      }}
                      aria-label={`Follow ${beat.producer}`}
                      title={`Follow ${beat.producer}`}
                      className="absolute -bottom-1.5 left-1/2 z-10 grid size-6 -translate-x-1/2 place-items-center rounded-full bg-brand text-brand-foreground shadow-lg transition hover:scale-110"
                    >
                      <Plus size={14} />
                    </button>
                  )}
              </div>
              <button
                onClick={() => onPoster({ producerId: beat.producerId })}
                className="min-w-0 flex-1 text-left"
              >
                <p className="truncate text-sm font-bold text-white">
                  {beat.producer}
                  {feedMode === 'following' && isNewBeat && (
                    <span className="ml-2 rounded-md bg-brand px-1.5 py-0.5 align-middle text-[9px] font-black text-brand-foreground">
                      New
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-white/65">
                  beat · <Play size={11} className="inline" fill="currentColor" />{' '}
                  {formatCount(beat.streams)} streams
                </p>
              </button>
            </div>

            <h1 className="line-clamp-2 break-words pr-1 text-3xl font-black leading-[1.05] tracking-tighter text-white drop-shadow-[0_2px_10px_rgba(0,0,0,.55)] sm:text-4xl md:text-6xl lg:text-7xl">
              {detailHref ? (
                <Link href={detailHref} className="underline-offset-4 hover:underline">
                  {beat.title}
                </Link>
              ) : (
                beat.title
              )}
            </h1>

            <div className="mt-2.5 flex max-w-full flex-wrap items-center gap-1.5 text-[11px] font-bold md:mt-3 md:gap-2 md:text-xs">
              <div className="[&_button]:bg-black/70 [&_button]:text-white [&_button:hover]:bg-white [&_button:hover]:text-black">
                <TagPills
                  tags={beat.tags}
                  onTag={tagName => {
                    if (previewMode) return
                    if (trackEngagement && !isOwnBeat) trackEvent(beat.id, 'TAG_TAP')
                    onTag(tagName)
                  }}
                />
              </div>
              {beat.bpm && <span className="shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white">{beat.bpm} BPM</span>}
              {beat.musicalKey && (
                <span className="shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white">{beat.musicalKey}</span>
              )}
              <span className="inline-flex shrink-0 items-center gap-1.5">
                {detailHref ? (
                  <Link
                    href={detailHref}
                    className="inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white underline-offset-2 hover:underline"
                  >
                    {beat.price === 0 ? (
                      <span className="rounded-full bg-brand px-2 py-0.5 font-black text-brand-foreground">FREE</span>
                    ) : (
                      `from $${beat.price}`
                    )}
                  </Link>
                ) : beat.price === 0 ? (
                  <span className="inline-flex min-h-6 shrink-0 items-center rounded-md bg-black/75 px-2 py-1 text-white">
                    <span className="rounded-full bg-brand px-2 py-0.5 font-black text-brand-foreground">FREE</span>
                  </span>
                ) : (
                  <span className="inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white">
                    from ${beat.price}
                  </span>
                )}
              </span>
              {beat.exclusivePriceCents !== null && !beat.exclusiveSold && (
                <span className="shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white">
                  Exclusive {formatMoney(beat.exclusivePriceCents)}
                </span>
              )}
              {beat.exclusiveSold && (
                <span className="shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-1 font-black text-red-300">
                  EXCLUSIVE: SOLD
                </span>
              )}
              {beat.licenseCount > 0 && (
                <span className="shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-1 text-white">
                  Licensed to {beat.licenseCount} artist{beat.licenseCount === 1 ? '' : 's'}
                </span>
              )}
            </div>

            {detailHref && (
              <Link
                href={detailHref}
                className="mt-2 inline-flex min-h-6 items-center gap-1.5 rounded-md bg-black/60 px-2 py-1 text-[11px] font-bold text-white underline underline-offset-2 hover:bg-black/85"
              >
                View license options and terms →
              </Link>
            )}

            {/* purchase / role notes live in the content column, never the rail */}
            {isArtist ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {emailUnverified && (
                  <div className="flex max-w-md flex-wrap items-center gap-2 rounded-xl border border-amber-300/50 bg-black/75 px-3 py-2 text-[11px] font-semibold leading-snug text-white md:text-xs">
                    <span>Verify your email to buy licenses.</span>
                    {onResendVerification && (
                      <button
                        type="button"
                        onClick={onResendVerification}
                        disabled={resendingVerification}
                        className="min-h-7 rounded-full bg-white px-3 py-1 text-[11px] font-black text-black disabled:opacity-60"
                      >
                        {resendingVerification ? 'Sending…' : 'Resend email'}
                      </button>
                    )}
                  </div>
                )}
                {beat.exclusiveSold ? (
                  <span className="rounded-full bg-black/70 px-3 py-2 text-[11px] font-black text-error">
                    SOLD
                  </span>
                ) : owned.includes('NON_EXCLUSIVE') ? (
                  <>
                    <span className="rounded-full bg-white/20 px-3 py-2 text-[11px] font-black text-white">
                      IN LIBRARY
                    </span>
                    {STUDIO_ENABLED && (
                      <Link
                        href={`/studio?beat=${beat.id}`}
                        className="rounded-full bg-white/15 px-3 py-2 text-[11px] font-black text-white hover:bg-white/25"
                      >
                        OPEN IN STUDIO
                      </Link>
                    )}
                  </>
                ) : beat.price === 0 ? (
                  <>
                    <button
                      onClick={onOffer}
                      className="min-h-10 rounded-full bg-white px-4 py-2 text-xs font-black text-black"
                    >
                      GET FREE
                    </button>
                    {STUDIO_ENABLED && (
                      <Link
                        href={`/studio?beat=${beat.id}`}
                        className="rounded-full bg-white/15 px-3 py-2 text-[11px] font-black text-white hover:bg-white/25"
                      >
                        OPEN IN STUDIO
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      onClick={onBuy}
                      disabled={beat.producerAcceptsPayments === false}
                      className="min-h-10 rounded-full bg-white px-4 py-2 text-xs font-black text-black disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-600 disabled:opacity-60"
                    >
                      BUY NOW
                    </button>
                    <button
                      onClick={onOffer}
                      disabled={beat.producerAcceptsPayments === false}
                      className="min-h-10 rounded-full border border-white/25 bg-black/70 px-4 py-2 text-xs font-black text-white hover:bg-black/85 disabled:cursor-not-allowed disabled:border-white/15 disabled:bg-black/50 disabled:text-white/40 disabled:opacity-60"
                    >
                      MAKE OFFER
                    </button>
                    {STUDIO_ENABLED && (
                      <Link
                        href={`/studio?beat=${beat.id}`}
                        className="rounded-full border border-white/25 px-3 py-2 text-[11px] font-black text-white/80 hover:bg-white/10"
                      >
                        TRY IN STUDIO
                      </Link>
                    )}
                    {beat.producerAcceptsPayments === false && (
                      <span className="max-w-full rounded-xl border border-white/20 bg-black/70 px-3 py-2 text-center text-[11px] font-semibold leading-snug text-white md:text-xs">
                        {NOT_ACCEPTING_PAYMENTS_NOTE}
                      </span>
                    )}
                  </>
                )}
              </div>
            ) : isProducer && !isOwnBeat ? (
              <p className="mt-2.5 inline-flex max-w-full rounded-xl border border-white/20 bg-black/70 px-3 py-2 text-[11px] font-semibold leading-snug text-white md:text-xs">
                Only artist accounts can buy licenses
              </p>
            ) : null}

            {showNav && (
              <div className="mt-4 hidden flex-wrap items-center gap-2 md:flex" aria-label="Beat navigation">
                <button
                  ref={prevBtnRef}
                  type="button"
                  onClick={goPrev}
                  disabled={!hasPrev}
                  aria-label="Previous beat"
                  className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-white/30 bg-black/90 px-3 py-2 text-xs font-black text-white backdrop-blur transition hover:bg-black disabled:cursor-not-allowed disabled:border-white/20 disabled:bg-black/90 disabled:text-white/75"
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                <span
                  className="min-w-16 rounded-md bg-black/75 px-2 py-1 text-center text-xs font-black tabular-nums text-white"
                  aria-live="polite"
                  aria-label={
                    typeof totalCount === 'number'
                      ? `Beat ${(currentIndex ?? 0) + 1} of ${totalCount}`
                      : `Beat ${(currentIndex ?? 0) + 1}`
                  }
                >
                  {typeof totalCount === 'number'
                    ? `${(currentIndex ?? 0) + 1} / ${totalCount}`
                    : `Beat ${(currentIndex ?? 0) + 1}`}
                </span>
                <button
                  ref={nextBtnRef}
                  type="button"
                  onClick={goNext}
                  disabled={!nextEnabled}
                  aria-label="Next beat"
                  className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-white/30 bg-black/90 px-3 py-2 text-xs font-black text-white backdrop-blur transition hover:bg-black disabled:cursor-not-allowed disabled:border-white/20 disabled:bg-black/90 disabled:text-white/75"
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            )}

            <Waveform
              peaks={beat.peaks ?? fallbackPeaks}
              progress={duration > 0 ? currentTime / duration : 0}
              currentTime={currentTime}
              duration={duration || beat.durationSec || 0}
              onSeek={seek}
              disabled={audioFailed}
            />
          </div>

          <div className="flex w-12 shrink-0 flex-col items-center gap-2 md:w-auto md:gap-3.5">
            <button
              onClick={toggleSound}
              disabled={audioFailed}
              aria-label={soundOn ? 'Mute beat' : 'Unmute beat'}
              className="group flex flex-col items-center disabled:opacity-40"
            >
              <span
                className={`grid size-11 place-items-center rounded-full bg-black/40 backdrop-blur transition group-active:scale-90 md:size-12 ${
                  soundOn ? 'text-white' : 'text-white/75'
                }`}
              >
                {soundOn ? <Volume2 size={22} /> : <VolumeX size={22} />}
              </span>
              <span className="sr-only">
                {audioFailed ? 'Preview unavailable' : soundOn ? 'Sound on' : 'Muted'}
              </span>
            </button>

            <ActionButton
              label="Like beat"
              count={likeCount}
              onClick={onLike}
              active={liked}
              activeClass="text-error"
            >
              <Heart size={24} fill={liked ? 'currentColor' : 'none'} />
            </ActionButton>

            <ActionButton label="Comment on beat" count={commentCount} onClick={onComment}>
              <MessageCircle size={24} />
            </ActionButton>

            <ActionButton
              label="Save beat"
              count={saveCount}
              onClick={onSave}
              active={saved}
              activeClass="text-white"
            >
              <Bookmark size={24} fill={saved ? 'currentColor' : 'none'} />
            </ActionButton>

            {!previewMode && (
              <div ref={shareMenuRef} className="relative flex flex-col items-center gap-1">
                <ActionButton
                  label="Share beat"
                  count={shareCount}
                  onClick={() => setShareMenuOpen(open => !open)}
                >
                  <Share2 size={24} />
                </ActionButton>
                {copied && (
                  <span className="absolute -top-8 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[10px] font-black text-black">
                    Link copied!
                  </span>
                )}
                {shareMenuOpen && (
                  <>
                    {/* click-away backdrop */}
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setShareMenuOpen(false)}
                      aria-hidden
                    />
                    <div className="absolute bottom-0 right-0 z-20 w-56 overflow-hidden rounded-2xl border border-white/15 bg-black/80 text-sm font-bold text-white backdrop-blur">
                      {onShareMessage && (
                        <button
                          onClick={() => {
                            setShareMenuOpen(false)
                            onShareMessage()
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-white/10"
                        >
                          Send in a message
                        </button>
                      )}
                      {onInstagramStory && beat.visibility !== 'PRIVATE' && (
                        <button
                          onClick={() => {
                            setShareMenuOpen(false)
                            shareMenuRef.current
                              ?.querySelector<HTMLButtonElement>('button[aria-label^="Share beat"]')
                              ?.focus()
                            onInstagramStory()
                          }}
                          className="w-full px-4 py-3 text-left hover:bg-white/10"
                        >
                          Share to Instagram Story
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setShareMenuOpen(false)
                          void handleShare()
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-white/10"
                      >
                        {typeof navigator !== 'undefined' && typeof navigator.share === 'function'
                          ? 'Share via…'
                          : 'Copy link'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {onNotInterested && !isOwnBeat && (
              <div ref={beatMenuRef} className="relative flex flex-col items-center gap-1">
                <button
                  type="button"
                  aria-label="Beat menu"
                  aria-haspopup="menu"
                  aria-expanded={beatMenuOpen}
                  onClick={() => {
                    if (previewMode) return
                    setBeatMenuOpen(open => !open)
                  }}
                  className="group grid size-11 place-items-center rounded-full bg-black/40 text-white backdrop-blur transition group-active:scale-90 md:size-12"
                >
                  <MoreHorizontal size={24} />
                </button>
                {beatMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setBeatMenuOpen(false)}
                      aria-hidden
                    />
                    <div
                      role="menu"
                      aria-label="Beat actions"
                      className="absolute bottom-0 right-0 z-20 w-52 overflow-hidden rounded-2xl border border-white/15 bg-black/80 text-sm font-bold text-white backdrop-blur"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setBeatMenuOpen(false)
                          if (previewMode) return
                          onNotInterested()
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-white/10"
                      >
                        Not interested
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
