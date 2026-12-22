'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Flame, Mic2, Trophy, Zap } from 'lucide-react'
import { Feed } from '@/components/app/feed'
import { ThemeToggleCompact } from '@/components/app/theme-toggle'
import { FeedbackButton } from '@/components/app/feedback'
import { EXPLORE_PAGE_SIZE } from '@/lib/explore'
import type { ShapedBeat } from '@/lib/beats'

/**
 * Guest (logged-out) explore experience: read-only feed with real playback,
 * tag filtering and the leaderboard. Every mutating action routes to the
 * sign-up prompt — the APIs themselves already answer 401.
 */

export type GuestLeaderRow = {
  rank: number
  title: string
  producer: string
  score: number
  likes: number
  comments: number
  shares: number
  streams: number
}

const SIGNUP_HREF = `/login?callbackUrl=${encodeURIComponent('/explore')}`

export function GuestExplore({
  beats,
  totalBeats,
  leaderboard,
  signedIn = false,
}: {
  beats: ShapedBeat[]
  totalBeats: number
  leaderboard: GuestLeaderRow[]
  signedIn?: boolean
}) {
  const [tab, setTab] = useState<'feed' | 'leaderboard'>('feed')
  const [tag, setTag] = useState<string | null>(null)
  const [loadedBeats, setLoadedBeats] = useState(beats)
  const [total, setTotal] = useState(totalBeats)
  const [index, setIndex] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const loadingMoreRef = useRef(false)

  const filtered = tag ? loadedBeats.filter(beat => beat.tags.includes(tag)) : loadedBeats
  const safeIndex = Math.min(index, Math.max(filtered.length - 1, 0))
  const beat = filtered[safeIndex]
  const displayTotal = tag ? filtered.length : total

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || loadedBeats.length >= total) return
    loadingMoreRef.current = true
    setLoadingMore(true)
    try {
      const res = await fetch(
        `/api/beats?offset=${loadedBeats.length}&limit=${EXPLORE_PAGE_SIZE}`,
        { cache: 'no-store' },
      )
      if (!res.ok) return
      const data = await res.json()
      const page: ShapedBeat[] = data.beats ?? []
      if (typeof data.total === 'number') setTotal(data.total)
      setLoadedBeats(current => {
        const known = new Set(current.map(item => item.id))
        return [...current, ...page.filter(item => !known.has(item.id))]
      })
    } catch {
      // keep current beats; retry on a later navigation
    } finally {
      loadingMoreRef.current = false
      setLoadingMore(false)
    }
  }, [loadedBeats.length, total])

  // Load the next page before the guest reaches the end of the loaded list.
  useEffect(() => {
    if (tab !== 'feed' || loadingMore) return
    if (safeIndex >= Math.max(0, filtered.length - 3) && loadedBeats.length < total) {
      void loadMore()
    }
  }, [tab, loadingMore, safeIndex, filtered.length, loadedBeats.length, total, loadMore])

  const goNext = () => {
    if (tag) {
      setIndex(i => Math.min(i + 1, Math.max(filtered.length - 1, 0)))
      return
    }
    if (index >= total - 1) return
    const next = index + 1
    if (next >= loadedBeats.length && loadedBeats.length < total) {
      void loadMore().then(() => setIndex(next))
      return
    }
    setIndex(next)
  }
  const goPrev = () => setIndex(i => Math.max(i - 1, 0))
  // any mutation wants an account — the UI routes to the sign-up prompt
  const signup = () => {
    window.location.href = SIGNUP_HREF
  }
  const loginTo = (destination: string) => {
    window.location.href = `/login?callbackUrl=${encodeURIComponent(destination)}`
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border/60 bg-background/90 px-4 py-3 backdrop-blur md:gap-3 md:px-12 md:py-4">
        <Link href="/explore" tabIndex={0} className="flex shrink-0 items-center gap-1.5" aria-label="PROD4ME Explore home">
          <div className="grid size-7 shrink-0 place-items-center rounded-md bg-brand text-brand-foreground">
            <Zap size={16} fill="currentColor" />
          </div>
          <span className="text-lg font-black tracking-tighter md:text-xl">
            PROD<span className="text-brand">4</span>ME
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5 md:gap-3">
          <ThemeToggleCompact variant="plain" />
          <FeedbackButton className="hidden rounded-xl px-3 py-2 text-xs font-bold text-muted-foreground hover:text-foreground sm:inline-flex" />
          {signedIn ? (
            <Link
              href="/"
              tabIndex={0}
              className="inline-flex min-h-9 items-center whitespace-nowrap rounded-xl bg-brand px-2 py-2 text-xs font-black text-brand-foreground md:px-4"
            >
              Open PROD4ME
            </Link>
          ) : (
            <>
              <Link href={SIGNUP_HREF} tabIndex={0} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-xl px-2 py-2 text-xs font-bold text-muted-foreground hover:text-foreground md:px-4">
                Log in
              </Link>
              <Link
                href="/signup"
                tabIndex={0}
                className="inline-flex min-h-9 items-center whitespace-nowrap rounded-xl bg-brand px-2 py-2 text-xs font-black text-brand-foreground md:px-4"
              >
                Sign up
              </Link>
            </>
          )}
        </div>
      </header>

      <div className="mx-auto flex max-w-md items-center justify-center gap-6 pb-2 md:max-w-none">
        <button
          onClick={() => setTab('feed')}
          aria-pressed={tab === 'feed'}
          className={`flex items-center gap-1.5 pb-1 text-sm font-bold ${tab === 'feed' ? 'text-foreground' : 'text-muted-foreground'}`}
        >
          <Flame size={16} /> Explore beats
        </button>
        <button
          onClick={() => setTab('leaderboard')}
          aria-pressed={tab === 'leaderboard'}
          className={`flex items-center gap-1.5 pb-1 text-sm font-bold ${tab === 'leaderboard' ? 'text-foreground' : 'text-muted-foreground'}`}
        >
          <Trophy size={16} /> Leaderboard
        </button>
      </div>

      {tab === 'feed' ? (
        beat ? (
          <Feed
            beat={beat}
            tag={tag}
            onTag={tagName => setTag(tagName)}
            onClear={() => setTag(null)}
            saved={false}
            onSave={signup}
            saveCount={beat.saves ?? 0}
            liked={false}
            onLike={signup}
            likeCount={beat.likes ?? 0}
            commentCount={beat.comments ?? 0}
            onComment={signup}
            shareCount={beat.shares ?? 0}
            onShare={signup}
            onOffer={signup}
            onBuy={signup}
            owned={[]}
            onNext={goNext}
            onPrev={goPrev}
            currentIndex={safeIndex}
            totalCount={displayTotal}
            detailHref={`/beats/${beat.id}`}
            trackEngagement={false}
            isArtist={false}
            onPoster={() => loginTo(`/?user=${encodeURIComponent(beat.producer)}`)}
          />
        ) : (
          <div className="mx-auto max-w-md px-5 py-24 text-center">
            <Mic2 size={32} className="mx-auto text-brand" />
            <h1 className="mt-4 text-2xl font-black">
              {tag ? `No beats tagged "${tag}" yet` : 'No beats yet'}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Producers are warming up. Sign up to be first in line when they drop.
            </p>
            <Link
              href="/signup"
              className="mt-6 inline-block rounded-xl bg-brand px-5 py-3 text-xs font-black text-brand-foreground"
            >
              Sign up
            </Link>
          </div>
        )
      ) : (
        <div className="mx-auto w-full max-w-2xl px-5 pb-28 pt-6">
          <h1 className="text-2xl font-black">This week&apos;s top beats</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ranked by likes, comments and shares — not raw streams.
          </p>
          {leaderboard.length === 0 ? (
            <p className="mt-8 rounded-2xl border border-border bg-surface p-6 text-sm text-muted-foreground">
              The race is on — no ranked beats this week yet. Play, like and share once you
              have an account!
            </p>
          ) : (
            <ol className="mt-6 flex flex-col gap-3">
              {leaderboard.map(row => (
                <li
                  key={`${row.rank}-${row.title}`}
                  className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-sm font-black">
                    #{row.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black">{row.title}</p>
                    <p className="text-xs text-muted-foreground">
                      by {row.producer} · {row.likes} likes · {row.comments} comments · {row.shares} shares
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-black text-brand">{row.score}</span>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-6 text-center text-xs text-muted-foreground">
            <Link href={SIGNUP_HREF} className="font-bold text-brand underline underline-offset-2">
              Sign up
            </Link>{' '}
            to like, comment and vote beats onto the board.
          </p>
        </div>
      )}
    </div>
  )
}
