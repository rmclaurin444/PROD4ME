'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { signOut } from 'next-auth/react'
import { Sidebar, MobileNav } from '@/components/app/sidebar'
import { Header } from '@/components/app/header'
import { usePersistedReactions } from '@/components/app/use-persisted-reactions'
import { Feed, FeedChrome } from '@/components/app/feed'
import { FeedScroller } from '@/components/app/feed-scroller'
import { UploadView } from '@/components/app/upload'
import { Dashboard } from '@/components/app/dashboard'
import { ProducerProfile, ArtistProfile } from '@/components/app/profiles'
import { InboxView, UserProfile, type InboxTab } from '@/components/app/inbox'
import { FollowListModal } from '@/components/app/follow-list-modal'
import { Comments, PostTrack } from '@/components/app/modals'
import { PurchaseModal, type PurchaseMode } from '@/components/app/purchase-modal'
import { BeatEditor } from '@/components/app/beat-editor'
import { PlaylistEditor } from '@/components/app/playlist-editor'
import { EditProfile } from '@/components/app/edit-profile'
import { resolveTheme, getInitials } from '@/components/app/data'
import type { SearchedUser } from '@/components/app/messages/user-search'
import { ShareBeatModal } from '@/components/app/messages/share-beat-modal'
import { usePoll } from '@/components/app/messages/use-poll'
import { usePreviewStatusPoll, type PreviewPatch } from '@/lib/preview/use-preview-poll'
import { MESSAGES_UNREAD_POLL_MS } from '@/lib/messaging/constants'
import type { ShapedBeat } from '@/lib/beats'
import type { ShapedLicense } from '@/lib/offers'
import type { ShapedPlaylist } from '@/lib/playlists'
import type { NotificationItem, OfferNotificationFilter } from '@/lib/notifications'
import { CheckCircle2, Loader2, RotateCw, UserRoundPlus } from 'lucide-react'
import { Avatar } from '@/components/app/ui'
import { LeaderboardView } from '@/components/app/leaderboard'
import { SettingsView } from '@/components/app/settings'
import { PreviewOverlay } from '@/components/app/preview-overlay'
import type { View } from '@/components/app/nav'
import { trackEvent } from '@/lib/recommendations/track'
import {
  claimRestore,
  claimTagChange,
  createFeedMountGuard,
  noteRestoredTag,
  noteTagClearedByOpen,
  placeOpenedBeat,
  shouldPersistFeedSession,
  takePendingBeatLink,
  type FeedMountGuard,
  type PendingBeatLink,
} from '@/lib/feed-deep-link'
import { SKIP_UNDER_MILLIS } from '@/lib/recommendations/constants'

const DEFAULT_BANNER = '/default-banner.svg'

type SessionUser = {
  id: string
  name: string
  username: string
  email: string
  role: string
  bio?: string | null
  banner?: string | null
  theme?: string | null
  avatar?: string | null
  emailVerified?: boolean
  followerCount?: number
  followingCount?: number
}

/** Real profile data from GET /api/users/[username]. */
type ProfileUser = {
  id: string
  name: string
  username: string
  role: string
  bio: string | null
  theme?: string | null
  avatarUrl: string | null
  bannerUrl?: string | null
  followerCount?: number
  followingCount?: number
  isFollowing?: boolean
}

function shuffleRestored<T>(items: T[]): T[] {
  const next = [...items]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}

export function AppShell({
  user,
  beats,
  myBeats: myBeatsProp,
  library,
  initialLiked = [],
  initialSaved = [],
  initialLikeCounts = {},
  initialSavedCounts = {},
  openOffers,
  producers,
  playlists = [],
  isAdmin,
}: {
  user: SessionUser
  beats: ShapedBeat[]
  /** All of the producer's own beats, including PRIVATE ones (dashboard/profile). */
  myBeats?: ShapedBeat[]
  library: ShapedLicense[]
  /** Persisted LIKE/SAVE beat ids for this user (rehydrated from events). */
  initialLiked?: string[]
  initialSaved?: string[]
  /** Authoritative counts for liked/saved beats, even if the session cache of
   *  feed beats predates the reaction. */
  initialLikeCounts?: Record<string, number>
  initialSavedCounts?: Record<string, number>
  openOffers: number
  producers: { id: string; name: string; username: string; avatar: string | null; bio: string | null }[]
  playlists?: ShapedPlaylist[]
  /** Admin-only: shows the /dev panel link in the sidebar. */
  isAdmin?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const userParam = searchParams.get('user')
  const isArtist = user.role === 'ARTIST'
  const isProducer = user.role === 'PRODUCER'
  const avatarText = getInitials(user.name)

  const initialTheme = resolveTheme(user.theme)

  const [view, setView] = useState<View>(userParam ? 'viewed-profile' : 'feed')
  const [index, setIndex] = useState(0)
  // feed data now streams from GET /api/feed (personalized + explore +
  // cursor pagination). `beats` (server props) still serve profile/dashboard.
  // Prompt 12: the session persists to sessionStorage (per user, 30 min) and
  // restores on reload; no more `%` wrap — index runs one past the end for
  // the "all caught up" card.
  // Prompt 13: per-tab sessions — feedBeats/index/feedCursor are the ACTIVE
  // tab's state; both tabs are kept in sessionsRef and persisted under
  // per-mode keys.
  const [feedBeats, setFeedBeats] = useState<ShapedBeat[]>([])
  const [feedCursor, setFeedCursor] = useState<string | null>(null)
  const [feedTag, setFeedTag] = useState<string | null>(null)
  const [feedLoading, setFeedLoading] = useState(false)
  const [feedInitialized, setFeedInitialized] = useState(false)
  const feedLoadingRef = useRef(false)
  const feedLoadPromiseRef = useRef<Promise<void> | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [feedToast, setFeedToast] = useState('')
  const [deepLinkLoading, setDeepLinkLoading] = useState(false)
  const [resendingVerification, setResendingVerification] = useState(false)
  const toastTimer = useRef<number | null>(null)
  /** saved return-tab session while a tag feed is active (Prompt 12 B.4) */
  const returnFeedRef = useRef<{ beats: ShapedBeat[]; index: number; cursor: string | null } | null>(null)
  // one guard per shell mount; a ref survives the Strict Mode effect re-run
  const mountGuardRef = useRef<FeedMountGuard | null>(null)
  if (mountGuardRef.current === null) mountGuardRef.current = createFeedMountGuard(null)
  // Prompt 13: feed tabs
  const [feedMode, setFeedMode] = useState<'foryou' | 'following'>('foryou')
  /** Test-mode banner sits in document flow above the app; the feed viewport
   *  subtracts its measured height so the page itself never scrolls. */
  const [bannerHeight, setBannerHeight] = useState(0)
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-test-mode-banner]')
    if (!el) {
      setBannerHeight(0)
      return
    }
    const measure = () => setBannerHeight(el.getBoundingClientRect().height)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  const [followedIds, setFollowedIds] = useState<string[]>([])
  const [hasNewFollowing, setHasNewFollowing] = useState(false)
  const [followingSuggestions, setFollowingSuggestions] = useState<
    Array<{ id: string; name: string; username: string; avatarUrl: string | null; coverUrl: string | null; isFollowing: boolean }>
  >([])
  const [followingLoaded, setFollowingLoaded] = useState(false)
  const sessionsRef = useRef<
    Record<'foryou' | 'following', { beats: ShapedBeat[]; index: number; cursor: string | null }>
  >({
    foryou: { beats: [], index: 0, cursor: null },
    following: { beats: [], index: 0, cursor: null },
  })
  /** Active tab kept in a ref too: async loadFeed responses and tab switches
   *  must compare against the mode active now, not a stale render closure. */
  const feedModeRef = useRef<'foryou' | 'following'>('foryou')
  useEffect(() => {
    feedModeRef.current = feedMode
  }, [feedMode])
  const [saved, setSaved] = useState<string[]>(initialSaved)
  const [liked, setLiked] = useState<string[]>(initialLiked)
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({
    ...Object.fromEntries(beats.map(b => [b.id, b.likes])),
    ...initialLikeCounts,
  })
  const [shareCounts, setShareCounts] = useState<Record<string, number>>(
    Object.fromEntries(beats.map(b => [b.id, b.shares]))
  )
  const [saveCounts, setSaveCounts] = useState<Record<string, number>>({
    ...Object.fromEntries(beats.map(b => [b.id, b.saves])),
    ...initialSavedCounts,
  })
  const [playingBeatId, setPlayingBeatId] = useState<string | null>(null)

  // Persisted optimistic like/save reactions: localStorage journal for the
  // fast-exit race + server counter reconciliation (see the hook).
  const { toggleLike, toggleSave } = usePersistedReactions({
    userId: user.id,
    feedModeRef,
    liked,
    saved,
    setLiked,
    setSaved,
    setLikeCounts,
    setSaveCounts,
  })
  const [purchase, setPurchase] = useState<{ mode: PurchaseMode } | null>(null)
  const [libraryState, setLibraryState] = useState<ShapedLicense[]>(library)
  const [editPriceBeat, setEditPriceBeat] = useState<ShapedBeat | null>(null)
  const [editingPlaylist, setEditingPlaylist] = useState<ShapedPlaylist | null>(null)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState('')
  const [commentError, setCommentError] = useState('')
  // Real comments, persisted in the database (Comment table). Fetched when
  // the comments modal opens; a freshly posted comment is appended without a
  // refetch. Keyed by beat id.
  const [comments, setComments] = useState<
    Record<string, { id: string; name: string; avatar: string; text: string }[]>
  >({})
  const [edit, setEdit] = useState(false)
  const [theme, setTheme] = useState(initialTheme)
  const [banner, setBanner] = useState(user.banner ?? DEFAULT_BANNER)
  const [bio, setBio] = useState(
    user.bio ?? (isArtist ? 'Artist on PROD4ME.' : 'Producer on PROD4ME.')
  )
  const [profileUser, setProfileUser] = useState<ProfileUser | null>(null)
  const [profileBeats, setProfileBeats] = useState<ShapedBeat[]>([])
  const [profilePlaylists, setProfilePlaylists] = useState<ShapedPlaylist[]>([])
  const [profileLoading, setProfileLoading] = useState(Boolean(userParam))
  const [profileError, setProfileError] = useState<string | null>(null)
  const [avatar, setAvatar] = useState(user.avatar ?? null)
  const [tracks, setTracks] = useState<
    { title: string; url: string; beat: string; art: string | null }[]
  >([])
  const [postOpen, setPostOpen] = useState(false)
  const [inboxTab, setInboxTab] = useState<InboxTab>('notifications')
  const [producerPanel, setProducerPanel] = useState<'dashboard' | 'inbox'>('dashboard')
  const [offersFilter, setOffersFilter] = useState<OfferNotificationFilter>('waiting')
  /** a conversation to deep-open in Messages (from the profile Message button) */
  const [openConversation, setOpenConversation] = useState<{
    id: string
    other: { id: string; name: string; username: string; avatarUrl: string | null }
  } | null>(null)
  const [messagesUnread, setMessagesUnread] = useState(0)
  /** beat queued for the "Send in a message" modal */
  const [shareBeat, setShareBeat] = useState<ShapedBeat | null>(null)
  /** owner preview overlay (Prompt 10): the producer's own beats in grid order */
  const [preview, setPreview] = useState<{ beats: ShapedBeat[]; startIndex: number } | null>(null)
  /** Prompt 13: paged follower/following list opened from a profile */
  const [followList, setFollowList] = useState<{ username: string; list: 'followers' | 'following' } | null>(null)

  useEffect(() => {
    // re-sync the library when the server sends refreshed props (post license grant)
    setLibraryState(library)
  }, [library])

  // ---- notifications (real data via GET /api/notifications) -----------------
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [notificationsLoading, setNotificationsLoading] = useState(true)
  const [unread, setUnread] = useState(0)
  /** Section id to scroll to after a view switch (offer items → Offers). */
  const pendingScrollRef = useRef<string | null>(null)
  const pendingScrollTimerRef = useRef<number | null>(null)

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      setNotifications(data.items ?? [])
      setUnread(data.unreadCount ?? 0)
    } catch {
      // notifications are non-critical — keep whatever we have on failure
    } finally {
      setNotificationsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadNotifications()
  }, [loadNotifications])

  /** Sequence guard: only the newest profile fetch may update the state, so
   *  opening user A then user B quickly can't let A's slower response
   *  overwrite B's profile. Leaving the profile view also bumps the counter,
   *  so an in-flight fetch can't resurrect a profile after Back. */
  const profileRequestRef = useRef(0)

  /** First run of the ?user= effect happens at mount: a user param then is a
   *  deep link / refresh restore (no pushed entry of ours to pop). */
  const firstParamRun = useRef(true)
  /** True while the current history entry was created by openProfile's
   *  router.push — the visible Back control then uses real history Back. */
  const pushedProfileRef = useRef(false)

  /** Fetches a public profile (GET /api/users/[username]). The URL (?user=)
   *  is the single source of truth — callers only navigate there. */
  const fetchProfile = useCallback(async (username: string) => {
    const request = ++profileRequestRef.current
    setProfileLoading(true)
    setProfileError(null)
    try {
      const res = await fetch(`/api/users/${encodeURIComponent(username)}`, { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (request !== profileRequestRef.current) return
      if (!res.ok) {
        setProfileUser(null)
        setProfileBeats([])
        setProfilePlaylists([])
        setProfileError(res.status === 404 ? 'User not found' : (data.error ?? 'Could not load profile'))
        setProfileLoading(false)
        setView('viewed-profile')
        return
      }
      // Opening your own profile URL is the owner's own Profile view, not a
      // visitor view with Follow/Message.
      if (data.user?.id === user.id) {
        setProfileUser(null)
        setProfileBeats([])
        setProfilePlaylists([])
        setProfileLoading(false)
        setView('profile')
        return
      }
      setProfileUser(data.user)
      setProfileBeats(data.beats ?? [])
      setProfilePlaylists(data.playlists ?? [])
      setProfileLoading(false)
      setView('viewed-profile')
    } catch {
      if (request !== profileRequestRef.current) return
      setProfileUser(null)
      setProfileBeats([])
      setProfilePlaylists([])
      setProfileError('Could not load profile')
      setProfileLoading(false)
      setView('viewed-profile')
    }
  }, [user.id])

  /** Opens the real public profile: a URL-driven soft navigation to
   *  /?user=<username>, which creates a real history entry so the browser
   *  Back/Forward buttons work. The ?user= effect below fetches and renders. */
  const openProfile = useCallback(
    (username: string) => {
      pushedProfileRef.current = true
      router.push(`/?user=${encodeURIComponent(username)}`)
    },
    [router]
  )

  // ?user= drives the viewed profile: present → fetch + render it; absent →
  // drop it (this covers mount/deep link/refresh AND browser Back/Forward,
  // because the App Router updates search params on history navigation).
  useEffect(() => {
    if (userParam) {
      if (!firstParamRun.current) pushedProfileRef.current = true
      firstParamRun.current = false
      setProfileLoading(true)
      setProfileError(null)
      setView('viewed-profile')
      void fetchProfile(userParam)
    } else {
      firstParamRun.current = false
      pushedProfileRef.current = false
      profileRequestRef.current++
      setProfileUser(null)
      setProfileBeats([])
      setProfilePlaylists([])
      setProfileLoading(false)
      setProfileError(null)
      setView(current => (current === 'viewed-profile' ? 'feed' : current))
    }
  }, [userParam, fetchProfile])

  /** Removes ?user= from the URL when the viewed profile is left outside of
   *  history navigation (nav click, openBeat, Message…), so a refresh doesn't
   *  re-open the old profile. Invalidation of in-flight fetches included. */
  const leaveProfileView = useCallback((preserveHistoryEntry = false) => {
    profileRequestRef.current++
    setProfileUser(null)
    setProfileBeats([])
    setProfilePlaylists([])
    setProfileLoading(false)
    setProfileError(null)
    if (!preserveHistoryEntry) {
      const url = new URL(window.location.href)
      if (url.searchParams.has('user')) {
        url.searchParams.delete('user')
        window.history.replaceState(null, '', `${url.pathname}${url.search}`)
      }
    }
  }, [])

  /** Visible Back control on a viewed profile. From a pushed entry that's a
   *  real history Back (the ?user= effect restores the previous view); from a
   *  deep link or refresh straight onto /?user=… there is no in-app entry to
   *  pop, so we go to the feed directly. */
  const closeViewedProfile = useCallback(() => {
    if (pushedProfileRef.current) {
      router.back()
    } else {
      leaveProfileView()
      setView('feed')
      router.replace('/')
    }
  }, [router, leaveProfileView])

  /** Nav clicks (sidebar + mobile nav): leaving the viewed profile drops it,
   *  so the Profile button always lands on the logged-in user's own profile
   *  and Discover always lands on the feed. */
  const handleNav = useCallback(
    (v: View) => {
      leaveProfileView()
      if (v === 'dashboard') setProducerPanel('dashboard')
      setView(v)
    },
    [leaveProfileView]
  )

  /** Opening the Notifications tab marks everything seen (unread → 0). */
  const markNotificationsSeen = useCallback(() => {
    setUnread(0)
    // Keep each row's unread dot/highlight until it is opened (or the page
    // reloads) so the user can see what was new; the server marks all seen.
    void fetch('/api/notifications', { method: 'POST' }).catch(() => {})
  }, [])

  // ---- messages unread badge (polls every 30s anywhere) ---------------------
  const refreshMessagesUnread = useCallback(async () => {
    try {
      const res = await fetch('/api/messages/unread-count', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      setMessagesUnread(data.count ?? 0)
    } catch {
      // badge is non-critical
    }
  }, [])

  usePoll(refreshMessagesUnread, MESSAGES_UNREAD_POLL_MS, true)

  // refresh the badge immediately on view/tab changes (e.g. after reading a thread)
  useEffect(() => {
    void refreshMessagesUnread()
  }, [view, inboxTab, refreshMessagesUnread])

  const showFeedToast = useCallback((message: string) => {
    setFeedToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setFeedToast(''), 4000)
  }, [])

  /** Engagement items open the beat in the feed. The producer's own beats
   *  never appear in their own Discover feed, so a missing beat is fetched
   *  by id and injected at the top instead of silently doing nothing. */
  const openBeat = useCallback(
    async (beatId: string) => {
      const fromViewedProfile = view === 'viewed-profile' && Boolean(profileUser)
      if (fromViewedProfile) {
        // Keep the profile entry in history so browser Back returns to it.
        leaveProfileView(true)
        setView('feed')
        router.push('/')
      } else {
        leaveProfileView()
      }
      const existing = feedBeats.findIndex(b => b.id === beatId)
      if (existing >= 0) {
        setView('feed')
        setIndex(existing)
        return
      }
      try {
        const res = await fetch(`/api/beats/${encodeURIComponent(beatId)}`, { cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          const shaped: ShapedBeat | undefined = data.beat
          if (shaped) {
            const placement = placeOpenedBeat(feedBeats, shaped)
            // Clearing the tag here is not a tag change for the tag effect:
            // it must neither reload the feed nor bring back the return feed
            // over the opened beat. Ordering model: scripts/deep-link.test.ts
            // (mountShell), incl. the restored-tag deep-link case.
            if (mountGuardRef.current) noteTagClearedByOpen(mountGuardRef.current)
            returnFeedRef.current = null
            setFeedTag(null)
            setFeedBeats(current => placeOpenedBeat(current, shaped).beats)
            setIndex(placement.index)
            setView('feed')
            return
          }
        } else if (res.status === 404) {
          setView('feed')
          showFeedToast('Beat not found.')
          return
        }
      } catch {
        // fall through to the error toast below
      }
      setView('feed')
      showFeedToast('Could not open that beat.')
    },
    [feedBeats, leaveProfileView, profileUser, router, showFeedToast, view]
  )

  /** Legacy share links (/ ?beat=<title>) carry a title, not an id — resolve it. */
  const resolveBeatByTitle = useCallback(
    async (title: string) => {
      try {
        const res = await fetch(`/api/beats?title=${encodeURIComponent(title)}`, { cache: 'no-store' })
        if (!res.ok) {
          showFeedToast('Beat not found.')
          return
        }
        const data = await res.json()
        const shaped: ShapedBeat | undefined = data.beats?.[0]
        if (shaped) await openBeat(shaped.id)
        else showFeedToast('Beat not found.')
      } catch {
        showFeedToast('Could not open that beat.')
      }
    },
    [openBeat, showFeedToast]
  )

  /** Offer/license items open the Offers section: the producer dashboard for
   *  producers, the artist profile for artists. The scroll happens once the
   *  target view has rendered (see pendingScrollRef below). */
  const openOffersSection = useCallback((filter: OfferNotificationFilter = 'waiting') => {
    setOffersFilter(filter)
    setProfileUser(null)
    if (isProducer) setProducerPanel('dashboard')
    setView(isProducer ? 'dashboard' : 'profile')
    pendingScrollRef.current = 'offers-section'
  }, [isProducer])

  const openNotification = useCallback(
    (item: NotificationItem) => {
      setNotifications(current =>
        current.map(n => (n.id === item.id ? { ...n, unread: false } : n))
      )
      if (item.action.kind === 'beat') void openBeat(item.action.beatId)
      else if (item.action.kind === 'profile') void openProfile(item.action.username)
      else if (item.action.kind === 'dashboard') {
        // payout notifications land on the producer dashboard (payouts card)
        setProfileUser(null)
        setProducerPanel('dashboard')
        setView('dashboard')
        pendingScrollRef.current = 'payouts-card'
      } else openOffersSection(item.action.filter)
    },
    [openBeat, openOffersSection, openProfile]
  )

  useEffect(() => {
    if (!pendingScrollRef.current) return
    let raf = 0
    let frames = 0
    const clearTimer = () => {
      if (pendingScrollTimerRef.current !== null) {
        window.clearTimeout(pendingScrollTimerRef.current)
        pendingScrollTimerRef.current = null
      }
    }
    const alignConversation = (ticks = 0) => {
      const target = document.getElementById('conversation-thread')
      if (!target) return
      // The producer dashboard inbox can finish loading after the thread
      // mounts; keep it aligned until its layout settles (or the user leaves).
      if (target.getBoundingClientRect().top > 24) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' })
      }
      if (ticks < 10) {
        pendingScrollTimerRef.current = window.setTimeout(() => alignConversation(ticks + 1), 150)
      } else {
        pendingScrollTimerRef.current = null
      }
    }
    const tryScroll = () => {
      const id = pendingScrollRef.current
      if (!id) return
      const target = document.getElementById(id)
      if (target) {
        target.scrollIntoView({ behavior: id === 'conversation-thread' ? 'auto' : 'smooth', block: 'start' })
        pendingScrollRef.current = null
        if (id === 'conversation-thread') {
          clearTimer()
          alignConversation(1)
        }
        return
      }
      // Targets inside a freshly opened conversation mount a frame later.
      if (++frames < 120) raf = requestAnimationFrame(tryScroll)
    }
    clearTimer()
    raf = requestAnimationFrame(tryScroll)
    return () => {
      cancelAnimationFrame(raf)
      clearTimer()
    }
  }, [view, producerPanel])

  /** Prompt 15: email buttons link to `/?open=…` (lib/emails/shared.ts
   *  appLinks). Handled once on load; the query is then removed so a reload
   *  doesn't re-trigger it. */
  const [settingsFocus, setSettingsFocus] = useState<string | null>(null)
  const [payoutsReturn, setPayoutsReturn] = useState(false)
  const [payoutsBank, setPayoutsBank] = useState(false)
  const deepLinkHandled = useRef(false)
  const pendingBeatRef = useRef<PendingBeatLink | null>(null)
  useEffect(() => {
    if (deepLinkHandled.current) return
    deepLinkHandled.current = true
    const params = new URLSearchParams(window.location.search)
    // Prompt 17: Stripe onboarding returns to /?view=dashboard&payouts=return
    // (a ?user= deep link is handled by the ?user= effect above and takes
    // precedence here because `open` is null for it)
    const open = params.get('open') ?? (params.get('view') === 'dashboard' ? 'dashboard' : null)
    if (!open) return
    if (params.get('payouts') === 'return') setPayoutsReturn(true)
    // Prompt 18: the bank-change flow returns to /?open=dashboard&payouts=bank
    if (params.get('payouts') === 'bank') setPayoutsBank(true)
    params.delete('open')
    params.delete('view')
    params.delete('payouts')
    const beatId = params.get('id')
    params.delete('id')
    // legacy share links used /?beat=<title> — resolve the title to a beat id
    const sharedBeatTitle = params.get('beat')
    params.delete('beat')
    const section = params.get('section')
    params.delete('section')
    const rest = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}`)

    if (open === 'offers') {
      openOffersSection()
    } else if (open === 'library') {
      setProfileUser(null)
      setView('profile')
      pendingScrollRef.current = 'library-section'
    } else if (open === 'dashboard') {
      setProfileUser(null)
      setProducerPanel('dashboard')
      setView('dashboard')
    } else if (open === 'beat' && beatId) {
      // Apply after the initial feed load/restore settles so it cannot be
      // replaced by the feed response arriving second.
      setDeepLinkLoading(true)
      pendingBeatRef.current = { id: beatId }
    } else if (open === 'beat' && sharedBeatTitle) {
      setDeepLinkLoading(true)
      pendingBeatRef.current = { title: sharedBeatTitle }
    } else if (!open && sharedBeatTitle) {
      // legacy /?beat=<title> links had no open= — still resolve the shared beat
      setDeepLinkLoading(true)
      pendingBeatRef.current = { title: sharedBeatTitle }
    } else if (open === 'settings') {
      setSettingsFocus(section && /^[a-z-]+$/.test(section) ? section : null)
      setView('settings')
    }
  }, [openOffersSection])

  const handleFeedTagTap = (tagName: string) => {
    setFeedTag(tagName === feedTag ? null : tagName)
  }

  const clearFeedTag = () => setFeedTag(null)

  // ---- personalized feed loading (server: lib/recommendations/*) -----------
  const loadFeed = (
    tag: string | null,
    mode: 'replace' | 'append',
    cursor: string | null = null,
    feed: 'foryou' | 'following' = 'foryou',
  ): Promise<void> => {
    if (feedLoadingRef.current) return feedLoadPromiseRef.current ?? Promise.resolve()
    feedLoadingRef.current = true
    setFeedLoading(true)
    const request = (async () => {
      try {
        const params = new URLSearchParams()
        if (tag) params.set('tag', tag)
        if (cursor) params.set('cursor', cursor)
        if (feed === 'following' && !tag) params.set('mode', 'following')
        const res = await fetch(`/api/feed${params.size > 0 ? `?${params.toString()}` : ''}`)
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Feed failed')
        const page: ShapedBeat[] = data.beats ?? []
        const nextCursor: string | null = data.nextCursor ?? null

        const active = () => feedModeRef.current === feed
        if (mode === 'replace') {
          if (active()) {
            setFeedBeats(page)
            setIndex(0)
          } else {
            sessionsRef.current[feed] = {
              ...sessionsRef.current[feed],
              beats: page,
              index: 0,
            }
          }
        } else {
          // append, deduping against anything already on the client
          const appendPage = (current: ShapedBeat[]) => {
            const known = new Set(current.map(beat => beat.id))
            const fresh = page.filter(beat => !known.has(beat.id))
            return [...current, ...fresh]
          }
          if (active()) {
            setFeedBeats(appendPage)
          } else {
            sessionsRef.current[feed] = {
              ...sessionsRef.current[feed],
              beats: appendPage(sessionsRef.current[feed].beats),
            }
          }
        }
        if (active()) setFeedCursor(nextCursor)
        else sessionsRef.current[feed].cursor = nextCursor
      } catch {
        // keep the current feed on failure
      } finally {
        feedLoadingRef.current = false
        feedLoadPromiseRef.current = null
        setFeedLoading(false)
      }
    })()
    feedLoadPromiseRef.current = request
    return request
  }

  /** A feed must never render blank: if the API failed or handed back an
   *  empty page, hydrate from the server-rendered breadth prop instead. */
  const ensureFeedNeverBlank = () => setFeedBeats(current => (current.length === 0 ? beats : current))

  /** Restored sessionStorage beats may carry stale producerAcceptsPayments;
   *  refresh the payment flag without changing the saved feed position. */
  const refreshPaymentStatuses = useCallback(async (targets: ShapedBeat[]) => {
    const ids = Array.from(new Set(targets.map(beat => beat.id))).slice(0, 500)
    if (ids.length === 0) return
    const statuses: Record<string, boolean> = {}
    try {
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50)
        const res = await fetch(
          `/api/beats/payment-status?ids=${encodeURIComponent(chunk.join(','))}`,
          { cache: 'no-store' }
        )
        if (!res.ok) continue
        const data = await res.json()
        Object.assign(statuses, data.statuses ?? {})
      }
    } catch {
      return
    }
    if (Object.keys(statuses).length === 0) return
    const apply = (list: ShapedBeat[]) =>
      list.map(beat =>
        beat.id in statuses
          ? { ...beat, producerAcceptsPayments: statuses[beat.id] }
          : beat
      )
    setFeedBeats(current => apply(current))
    sessionsRef.current.foryou.beats = apply(sessionsRef.current.foryou.beats)
    sessionsRef.current.following.beats = apply(sessionsRef.current.following.beats)
  }, [])

  /** Restored sessionStorage beats carry old counters — fetch the
   *  authoritative values from the DB and update visible feed + session. */
  const refreshFeedCounters = useCallback(async (targets: ShapedBeat[]) => {
    const ids = Array.from(new Set(targets.map(beat => beat.id))).slice(0, 500)
    if (ids.length === 0) return
    type Counters = {
      streams: number
      likes: number
      saves: number
      shares: number
      comments: number
    }
    const counters: Record<string, Counters> = {}
    try {
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100)
        const res = await fetch('/api/beats/counters?ids=' + encodeURIComponent(chunk.join(',')), {
          cache: 'no-store',
        })
        if (!res.ok) continue
        const data = (await res.json()) as { counters?: Record<string, Counters> }
        Object.assign(counters, data.counters ?? {})
      }
    } catch {
      return
    }
    if (Object.keys(counters).length === 0) return
    const apply = (list: ShapedBeat[]) =>
      list.map(beat => {
        const next = counters[beat.id]
        return next ? { ...beat, ...next } : beat
      })
    setFeedBeats(current => apply(current))
    sessionsRef.current.foryou.beats = apply(sessionsRef.current.foryou.beats)
    sessionsRef.current.following.beats = apply(sessionsRef.current.following.beats)
    setLikeCounts(current => {
      const next = { ...current }
      for (const [id, c] of Object.entries(counters)) next[id] = c.likes
      return next
    })
    setSaveCounts(current => {
      const next = { ...current }
      for (const [id, c] of Object.entries(counters)) next[id] = c.saves
      return next
    })
    setShareCounts(current => {
      const next = { ...current }
      for (const [id, c] of Object.entries(counters)) next[id] = c.shares
      return next
    })
  }, [])
  /** Patch pending full-length watermarked previews in the active feed and cached
   *  tab sessions when the lightweight status poll reports READY/FAILED. */
  const patchPreviewStatuses = useCallback((updates: Record<string, PreviewPatch>) => {
    const apply = (list: ShapedBeat[]) => {
      let changed = false
      const next = list.map(beat => {
        const patch = updates[beat.id]
        if (
          !patch ||
          (beat.previewStatus === patch.previewStatus && beat.audioUrl === patch.audioUrl)
        ) {
          return beat
        }
        changed = true
        return { ...beat, previewStatus: patch.previewStatus, audioUrl: patch.audioUrl }
      })
      return changed ? next : list
    }
    setFeedBeats(apply)
    for (const mode of ['foryou', 'following'] as const) {
      const session = sessionsRef.current[mode]
      if (session) session.beats = apply(session.beats)
    }
  }, [])
  usePreviewStatusPoll(feedBeats, patchPreviewStatuses)

  // ---- Prompt 12/13: session persistence (sessionStorage, per user+mode,
  //  30 min). Each tab keeps its own session under its own key. --------------
  // Bump when ShapedBeat payload shape changes (v3 added preview fields).
  const FEED_SESSION_VERSION = 3
  const sessionKeyFor = (mode: 'foryou' | 'following') => `prod4me-feed:${user.id}:${mode}`

  // restore once on mount (client only — no SSR access to sessionStorage):
  // saved sessions younger than 30 minutes replace the initial fetches.
  // Runs once per shell mount: under Strict Mode the re-run must not restore
  // again or start a second load that would replace the restored/deep-linked beat.
  useEffect(() => {
    const guard = mountGuardRef.current
    if (!guard || !claimRestore(guard)) return
    const restoreOne = (mode: 'foryou' | 'following') => {
      try {
        const raw = sessionStorage.getItem(sessionKeyFor(mode))
        if (!raw) return null
        const parsed = JSON.parse(raw) as {
          version?: number
          beats?: ShapedBeat[]
          index?: number
          cursor?: string | null
          tag?: string | null
          savedAt?: number
        }
        if (
          parsed.version === FEED_SESSION_VERSION &&
          parsed.beats?.length &&
          parsed.savedAt &&
          Date.now() - parsed.savedAt < 30 * 60 * 1000
        ) {
          sessionsRef.current[mode] = {
            beats: parsed.beats,
            index: parsed.index ?? 0,
            cursor: parsed.cursor ?? null,
          }
          return parsed
        }
      } catch {
        // corrupt or unavailable storage — fall through to a fresh feed
      }
      return null
    }

    const restoredForYou = restoreOne('foryou')
    const restoredFollowing = restoreOne('following')
    const restoredBeats = [
      ...(restoredForYou?.beats ?? []),
      ...(restoredFollowing?.beats ?? []),
    ]
    if (restoredBeats.length > 0) {
      void refreshPaymentStatuses(restoredBeats)
      void refreshFeedCounters(restoredBeats)
    }
    if (restoredForYou) {
      // Restored feeds keep their beats/cursor but start in a scrambled order
      // at the top, with authoritative counters re-synced above.
      const scrambled = shuffleRestored(restoredForYou.beats!)
      sessionsRef.current.foryou = {
        beats: scrambled,
        index: 0,
        cursor: restoredForYou.cursor ?? null,
      }
      setFeedBeats(scrambled)
      setIndex(0)
      setFeedCursor(restoredForYou.cursor ?? null)
      setFeedTag(restoredForYou.tag ?? null)
      noteRestoredTag(guard, restoredForYou.tag ?? null)
      setFeedInitialized(true)
      return
    }
    void loadFeed(feedTag, 'replace', null, 'foryou').finally(() => {
      ensureFeedNeverBlank()
      setFeedInitialized(true)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A ?open=beat deep link is held until the first feed load or session
  // restore has settled; then open it against that settled feed state.
  useEffect(() => {
    const pending = takePendingBeatLink(feedInitialized, pendingBeatRef)
    if (!pending) return
    setDeepLinkLoading(true)
    const opening = pending.id
      ? openBeat(pending.id)
      : pending.title
        ? resolveBeatByTitle(pending.title)
        : Promise.resolve()
    void opening.finally(() => setDeepLinkLoading(false))
  }, [feedInitialized, openBeat, resolveBeatByTitle])

  // persist the active session under its per-mode key whenever it changes —
  // never before restore/first load settles: the empty initial state would
  // overwrite the saved session before restore has applied it.
  useEffect(() => {
    if (!shouldPersistFeedSession(feedInitialized)) return
    try {
      sessionStorage.setItem(
        sessionKeyFor(feedMode),
        JSON.stringify({
          version: FEED_SESSION_VERSION,
          beatIds: feedBeats.map(b => b.id),
          beats: feedBeats,
          index,
          cursor: feedCursor,
          tag: feedTag,
          savedAt: Date.now(),
        })
      )
    } catch {
      // storage full/unavailable — the feed still works, it just won't restore
    }
  }, [feedBeats, index, feedCursor, feedTag, feedMode, feedInitialized])

  /** Prompt 12/13: tag feeds are separate sessions — the return tab's beats,
   *  index, and cursor are saved before switching and restored untouched
   *  when the tag clears (no reload). */
  useEffect(() => {
    // only a real tag change loads: the mount run (and its Strict Mode
    // re-run) and the tag restore put back are handled by the mount effect
    if (!mountGuardRef.current || !claimTagChange(mountGuardRef.current, feedTag)) return
    if (feedTag) {
      if (!returnFeedRef.current) {
        returnFeedRef.current = { beats: feedBeats, index, cursor: feedCursor }
      }
      void loadFeed(feedTag, 'replace').finally(ensureFeedNeverBlank)
    } else if (returnFeedRef.current) {
      const main = returnFeedRef.current
      returnFeedRef.current = null
      setFeedBeats(main.beats)
      setIndex(main.index)
      setFeedCursor(main.cursor)
    } else {
      void loadFeed(null, 'replace', null, feedMode).finally(ensureFeedNeverBlank)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedTag])

  // ---- Prompt 13: tab switching — per-tab sessions, pause the left tab's
  // audio (the Feed remounts with the other tab's beat), mark seen, prefetch
  const switchFeedMode = useCallback(
    (mode: 'foryou' | 'following') => {
      if (mode === feedMode) return
      // park the active session
      sessionsRef.current[feedMode] = { beats: feedBeats, index, cursor: feedCursor }
      feedModeRef.current = mode
      setFeedMode(mode)
      if (mode === 'following') {
        void fetch('/api/feed/following/seen', { method: 'POST' }).catch(() => {})
        setHasNewFollowing(false)
      }
      const target = sessionsRef.current[mode]
      if (target.beats.length > 0) {
        setFeedBeats(target.beats)
        setIndex(target.index)
        setFeedCursor(target.cursor)
      } else {
        setFeedBeats([])
        setIndex(0)
        setFeedCursor(null)
        void loadFeed(null, 'replace', null, mode).finally(() => {})
      }
    },
    [feedMode, feedBeats, index, feedCursor]
  )

  // has-new dot: check on load and every 5 minutes while the feed is open
  useEffect(() => {
    if (view !== 'feed') return
    const checkHasNew = () => {
      void fetch('/api/feed/following/has-new', { cache: 'no-store' })
        .then(res => (res.ok ? res.json() : null))
        .then(data => setHasNewFollowing(Boolean(data?.hasNew)))
        .catch(() => {})
    }
    checkHasNew()
    const timer = window.setInterval(checkHasNew, 5 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [view])

  // Prompt 13: suggested producers for the Following tab's empty state —
  // this week's leaderboard top producers, falling back to the most streamed
  useEffect(() => {
    if (view !== 'feed' || feedMode !== 'following' || followedIds.length > 0) return
    const load = async () => {
      try {
        const res = await fetch('/api/feed/following/suggestions', { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        setFollowingSuggestions(data.suggestions ?? [])
      } catch {
        // suggestions are best-effort
      }
    }
    void load()
  }, [view, feedMode, followedIds.length])

  // followed producer ids (drives the feed + badge and the Following tab)
  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/follows', { cache: 'no-store' })
        if (!res.ok) return
        const data = await res.json()
        setFollowedIds(data.followedIds ?? [])
      } catch {
        // follow state is cosmetic until the next follow action
      }
    }
    void load()
  }, [])

  const beat = feedBeats[index] ?? null
  const beatId = beat?.id ?? ''
  const currentBeatIsOwn = Boolean(beat && beat.producerId === user.id)

  const ownedForBeat = useMemo(
    () =>
      new Set(
        libraryState
          .filter(l => l.beat.id === beatId)
          .map(l => l.licenseType as 'NON_EXCLUSIVE' | 'EXCLUSIVE')
      ),
    [libraryState, beatId]
  )

  const myBeats = useMemo(
    () => myBeatsProp ?? beats.filter(b => b.producerId === user.id),
    [myBeatsProp, beats, user.id]
  )

  const handleShare = (targetBeatId: string, isOwn: boolean) => {
    if (!targetBeatId) return
    setShareCounts(c => ({ ...c, [targetBeatId]: (c[targetBeatId] ?? 0) + 1 }))
    // engagement: a share is a real signal — weight 3 (navigator share,
    // clipboard copy, and message shares all route through here)
    if (!isOwn) trackEvent(targetBeatId, 'SHARE', { feed: feedMode })
  }

  // Real comments only — no demo data. The list comes from
  // GET /api/comments/[beatId] when the modal opens.
  const currentComments = comments[beatId] ?? []

  useEffect(() => {
    if (!commentsOpen || !beatId) return
    setCommentError('')
    let cancelled = false
    fetch(`/api/comments/${beatId}`)
      .then(res => res.json())
      .then(data => {
        if (!cancelled && Array.isArray(data.comments)) {
          setComments(prev => ({ ...prev, [beatId]: data.comments }))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [commentsOpen, beatId])

  const postComment = async () => {
    const text = commentDraft.trim()
    if (!text || !beat) return
    try {
      const res = await fetch(`/api/comments/${beat.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not post comment')
      setComments(prev => ({ ...prev, [beat.id]: [...(prev[beat.id] ?? []), data.comment] }))
      if (!currentBeatIsOwn) trackEvent(beatId, 'COMMENT', { feed: feedMode })
      setCommentDraft('')
      setCommentError('')
    } catch (err) {
      // keep the draft so the user can retry without retyping
      setCommentError(err instanceof Error ? err.message : 'Could not post comment')
    }
  }

  const roleLabel = isArtist ? 'Artist' : 'Producer'

  // badge = notifications unread (Prompt 8) + messages unread
  const inboxBadge = unread + messagesUnread

  // Engagement: STREAM vs SKIP. A beat needs SKIP_UNDER_MILLIS (3s) of
  // ACTIVE AUDIO PLAYBACK while visible (paused/failed/unavailable audio does
  // not count). The timer fires at the 3s mark, so a stream still counts when
  // the tab closes after listening. Leaving a beat before it streams records
  // the existing SKIP. Each beat appearance yields STREAM or SKIP, never both.
  // Hidden tabs pause both clocks and cancel the timer; returning resumes the
  // remaining playback time. Streams of a producer's own beats are not
  // recorded (client check; the server ignores them too).
  const viewRef = useRef<{
    beatId: string
    isOwnBeat: boolean
    watchedMs: number
    sinceVisible: number | null
    playedMs: number
    sincePlaying: number | null
    streamStarted: boolean
    timer: ReturnType<typeof setTimeout> | null
  } | null>(null)
  const playingBeatIdRef = useRef<string | null>(null)
  useEffect(() => {
    playingBeatIdRef.current = playingBeatId
  }, [playingBeatId])

  const handlePlaybackChange = useCallback((id: string, playing: boolean) => {
    setPlayingBeatId(current => (playing ? id : current === id ? null : current))
  }, [])

  const clearStreamTimer = () => {
    const current = viewRef.current
    if (current?.timer) {
      clearTimeout(current.timer)
      current.timer = null
    }
  }

  const finishVisible = (viewState: NonNullable<typeof viewRef.current>, now: number) => {
    if (viewState.sinceVisible !== null) {
      viewState.watchedMs += now - viewState.sinceVisible
      viewState.sinceVisible = null
    }
  }

  const finishPlaying = (viewState: NonNullable<typeof viewRef.current>, now: number) => {
    if (viewState.sincePlaying !== null) {
      viewState.playedMs += now - viewState.sincePlaying
      viewState.sincePlaying = null
    }
  }

  const armStreamTimer = (viewState: NonNullable<typeof viewRef.current>) => {
    if (viewState.timer || viewState.streamStarted || viewState.isOwnBeat) return
    if (viewState.sincePlaying === null || viewRef.current !== viewState) return
    const remaining = Math.max(SKIP_UNDER_MILLIS - viewState.playedMs, 0)
    viewState.timer = setTimeout(() => {
      viewState.timer = null
      if (viewRef.current !== viewState) return
      if (viewState.sincePlaying === null) return
      const now = Date.now()
      viewState.playedMs += now - viewState.sincePlaying
      viewState.sincePlaying = now
      viewState.streamStarted = true
      trackEvent(viewState.beatId, 'STREAM', { feed: feedModeRef.current })
    }, remaining)
  }

  const isOwnBeatVisible = currentBeatIsOwn
  const currentBeatPlaying = !isOwnBeatVisible && view === 'feed' && playingBeatId === beatId

  useEffect(() => {
    const watchingFeed = view === 'feed' && beatId.length > 0
    const current = viewRef.current
    const now = Date.now()

    if (watchingFeed) {
      if (!current || current.beatId !== beatId) {
        if (current) {
          finishVisible(current, now)
          finishPlaying(current, now)
          if (!current.isOwnBeat && !current.streamStarted && current.watchedMs < SKIP_UNDER_MILLIS) {
            trackEvent(current.beatId, 'SKIP', { feed: feedModeRef.current })
          }
        }
        clearStreamTimer()

        const next = {
          beatId,
          isOwnBeat: isOwnBeatVisible,
          watchedMs: 0,
          sinceVisible: document.visibilityState === 'visible' ? now : null,
          playedMs: 0,
          sincePlaying: currentBeatPlaying && document.visibilityState === 'visible' ? now : null,
          streamStarted: false,
          timer: null as ReturnType<typeof setTimeout> | null,
        }
        viewRef.current = next
        armStreamTimer(next)
      } else {
        const wasPlaying = current.sincePlaying !== null
        if (wasPlaying && !currentBeatPlaying) {
          finishPlaying(current, now)
          clearStreamTimer()
        } else if (!wasPlaying && currentBeatPlaying && document.visibilityState === 'visible') {
          current.sincePlaying = now
          armStreamTimer(current)
        }
      }
    } else if (current) {
      finishVisible(current, now)
      finishPlaying(current, now)
      if (!current.isOwnBeat && !current.streamStarted && current.watchedMs < SKIP_UNDER_MILLIS) {
        trackEvent(current.beatId, 'SKIP', { feed: feedModeRef.current })
      }
      clearStreamTimer()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beatId, view, isOwnBeatVisible, currentBeatPlaying])

  // Cancel a pending stream timer if the shell unmounts mid-view.
  useEffect(() => {
    return () => {
      clearStreamTimer()
      viewRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // visibility: pause/resume both clocks (only visible + playing counts)
  useEffect(() => {
    const onVisibility = () => {
      const current = viewRef.current
      if (!current) return
      const now = Date.now()
      if (document.visibilityState === 'hidden') {
        finishVisible(current, now)
        finishPlaying(current, now)
        clearStreamTimer()
      } else {
        current.sinceVisible = now
        if (playingBeatIdRef.current === current.beatId) {
          current.sincePlaying = now
          armStreamTimer(current)
        }
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- navigation: scroll the snap scroller via the controlled index ------
  // Native touch/wheel already scrolls the container; the Next/Previous
  // controls, keyboard and preview overlay still move by one card.
  const endCardAvailable =
    feedBeats.length > 0 && !feedCursor && !feedLoading && !deepLinkLoading
  const go = useCallback(
    (direction: 'next' | 'prev') => {
      if (direction === 'next') {
        if (index < feedBeats.length - 1) {
          setIndex(index + 1)
        } else if (index === feedBeats.length - 1) {
          // one past the end → the "all caught up" card (only once there is
          // no next page; otherwise the prefetch effect appends more cards)
          if (endCardAvailable) setIndex(feedBeats.length)
          else if (feedCursor && !feedLoadingRef.current) {
            void loadFeed(feedTag, 'append', feedCursor, feedMode)
          }
        }
      } else {
        setIndex(current => Math.max(current - 1, 0))
      }
    },
    [index, feedBeats.length, endCardAvailable, feedCursor, feedLoading, feedTag, feedMode]
  )

  // Pagination prefetch: settle near the end of the loaded list so the next
  // swipe already has real cards (same feel as the old onNext prefetch).
  useEffect(() => {
    if (view !== 'feed' || preview || !feedInitialized) return
    if (!feedCursor || feedLoadingRef.current || feedBeats.length === 0) return
    if (index >= feedBeats.length - 2) {
      void loadFeed(feedTag, 'append', feedCursor, feedMode)
    }
  }, [view, preview, feedInitialized, index, feedBeats.length, feedCursor, feedTag, feedMode])

  // keyboard: ArrowDown / j next, ArrowUp / k prev — only while actually
  // viewing the feed, never while typing
  useEffect(() => {
    if (view !== 'feed' || preview) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault()
        go('next')
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault()
        go('prev')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, preview, go])

  // ---- Prompt 12: refresh feed --------------------------------------------

  /** Prompt: unverified accounts browse freely but can't purchase — tapping
   *  Buy/Offer sends them to the verification screen (which has a link back). */
  const requireVerificationToPurchase = () => {
    if (user.emailVerified !== false) return false
    showFeedToast('Verify your email to purchase')
    router.push('/verify-pending')
    return true
  }

  const resendVerificationEmail = useCallback(async () => {
    if (resendingVerification) return
    setResendingVerification(true)
    try {
      const res = await fetch('/api/auth/resend-verification', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not resend verification email')
      if (data.verified) {
        router.refresh()
        showFeedToast('Email verified — you can purchase now.')
        return
      }
      showFeedToast(
        data.emailSent
          ? 'Verification email sent — check your inbox.'
          : data.devLink
            ? 'Link created — no email sent in development.'
            : 'Verification email sent — check your inbox.'
      )
    } catch (err) {
      showFeedToast(err instanceof Error ? err.message : 'Could not resend verification email')
    } finally {
      setResendingVerification(false)
    }
  }, [resendingVerification, router, showFeedToast])

  /** Explicit "Not interested": record strong negative signal, remove the beat
   *  from the current session immediately (server excludes it permanently), and
   *  suppress the incidental SKIP if the view is changing under 3s. */
  const markNotInterested = useCallback(
    (targetBeatId: string, isOwn: boolean) => {
      if (!targetBeatId || preview || isOwn) return
      const currentView = viewRef.current
      if (currentView && currentView.beatId === targetBeatId) {
        currentView.streamStarted = true
        clearStreamTimer()
      }
      trackEvent(targetBeatId, 'NOT_INTERESTED', { feed: feedMode })
      sessionsRef.current.foryou.beats = sessionsRef.current.foryou.beats.filter(
        b => b.id !== targetBeatId
      )
      sessionsRef.current.following.beats = sessionsRef.current.following.beats.filter(
        b => b.id !== targetBeatId
      )
      setFeedBeats(current => current.filter(b => b.id !== targetBeatId))
    },
    [feedMode, preview]
  )

  const refreshFeed = useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      const params = new URLSearchParams()
      // Refresh starts a fresh first page from the top ranked pool; it must
      // not carry the old pagination cursor into the request.
      if (feedMode === 'foryou') params.set('refresh', '1')
      const res = await fetch(`/api/feed?${params.toString()}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Refresh failed')
      setFeedBeats(data.beats ?? [])
      setIndex(0)
      setFeedCursor(data.nextCursor ?? null)
      if (data.caughtUp) {
        showFeedToast("You've seen everything new. Showing popular beats again.")
      }
    } catch {
      showFeedToast("Couldn't refresh. Try again.")
    } finally {
      setRefreshing(false)
    }
  }, [feedMode, refreshing, showFeedToast])

  /** Prompt 13: optimistic follow toggle (rollback on failure). */
  const toggleFollow = useCallback(
    async (targetId: string) => {
      const isFollowing = followedIds.includes(targetId)
      setFollowedIds(current =>
        isFollowing ? current.filter(id => id !== targetId) : [...current, targetId]
      )
      try {
        const res = await fetch(`/api/follows/${targetId}`, {
          method: isFollowing ? 'DELETE' : 'POST',
        })
        if (!res.ok) throw new Error()
      } catch {
        setFollowedIds(current =>
          isFollowing ? [...current, targetId] : current.filter(id => id !== targetId)
        )
        showFeedToast('Follow failed. Try again.')
      }
    },
    [followedIds, showFeedToast]
  )

  const producerWorkspaceToggle = (
    <div
      role="group"
      aria-label="Producer workspace"
      className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface p-1"
    >
      {(['dashboard', 'inbox'] as const).map(panel => {
        const active = producerPanel === panel
        return (
          <button
            key={panel}
            type="button"
            onClick={() => setProducerPanel(panel)}
            aria-pressed={active}
            className={`flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-black transition ${
              active
                ? 'bg-brand text-brand-foreground'
                : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground'
            }`}
          >
            {panel === 'dashboard' ? 'Dashboard' : 'Inbox'}
            {panel === 'inbox' && inboxBadge > 0 && (
              <span
                className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10px] ${
                  active ? 'bg-background/20 text-brand-foreground' : 'bg-surface-2 text-foreground'
                }`}
              >
                {inboxBadge > 9 ? '9+' : inboxBadge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )

  const isFeedView = view === 'feed'

  // ---- feed carousel: every loaded beat is a snap card ---------------------
  const feedChrome = (
    <FeedChrome
      feedMode={feedMode}
      onModeChange={mode => switchFeedMode(mode)}
      hasNewFollowing={hasNewFollowing}
      tag={feedTag}
      onClear={clearFeedTag}
      onRefresh={() => void refreshFeed()}
      refreshing={refreshing}
    />
  )

  const feedSlides: React.ReactNode[] = feedBeats.map((b, i) => {
    const bId = b.id
    const bOwn = b.producerId === user.id
    const ownedForCard = libraryState
      .filter(l => l.beat.id === bId)
      .map(l => l.licenseType as 'NON_EXCLUSIVE' | 'EXCLUSIVE')
    return (
      <Feed
        key={bId}
        beat={b}
        active={i === index}
        onPlaybackChange={handlePlaybackChange}
        onTag={handleFeedTagTap}
        saved={saved.includes(bId)}
        onSave={() => toggleSave(bId, bOwn, saveCounts[bId] ?? b.saves ?? 0)}
        saveCount={saveCounts[bId] ?? b.saves ?? 0}
        liked={liked.includes(bId)}
        onLike={() => toggleLike(bId, bOwn, likeCounts[bId] ?? b.likes ?? 0)}
        likeCount={likeCounts[bId] ?? b.likes ?? 0}
        commentCount={comments[bId]?.length ?? b.comments ?? 0}
        onComment={() => {
          setIndex(i)
          setCommentsOpen(true)
        }}
        shareCount={shareCounts[bId] ?? b.shares ?? 0}
        onShare={() => handleShare(bId, bOwn)}
        onShareMessage={() => setShareBeat(b)}
        onOffer={() => {
          if (requireVerificationToPurchase()) return
          setIndex(i)
          setPurchase({ mode: 'offer' })
        }}
        onBuy={() => {
          if (requireVerificationToPurchase()) return
          setIndex(i)
          setPurchase({ mode: 'buy' })
        }}
        isArtist={isArtist}
        isProducer={isProducer}
        emailUnverified={user.emailVerified === false}
        onResendVerification={() => void resendVerificationEmail()}
        resendingVerification={resendingVerification}
        currentIndex={i}
        hasNext={
          i < feedBeats.length - 1 || Boolean(feedCursor) || feedLoading || endCardAvailable
        }
        owned={ownedForCard}
        onPoster={posterUser => {
          // resolve the real producer row so the profile shows true
          // data from the API — fall back to nothing if unknown
          const real = producers.find(p => p.id === posterUser.producerId)
          if (real) void openProfile(real.username)
        }}
        onNext={() => go('next')}
        onPrev={() => go('prev')}
        feedMode={feedMode}
        followedProducerIds={followedIds}
        onFollowProducer={producerId => void toggleFollow(producerId)}
        onNotInterested={bOwn ? undefined : () => markNotInterested(bId, bOwn)}
        isOwnBeat={bOwn}
        isNewBeat={Boolean(b.isNew)}
      />
    )
  })

  if (endCardAvailable) {
    feedSlides.push(
      // Prompt 12: end of the session — no wrapping, just the card
      <div
        key="feed-end"
        className="grid h-full w-full place-items-center overflow-y-auto bg-background px-5 pb-10 pt-24 text-center text-foreground"
      >
        <div className="mx-auto w-full max-w-md">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-surface-2 text-brand">
            <CheckCircle2 size={26} />
          </div>
          <h2 className="mt-5 text-2xl font-black">You&apos;re all caught up</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {feedMode === 'following'
              ? 'You have seen every new beat from the people you follow.'
              : 'You have seen every beat in this feed session.'}
          </p>
          {feedMode === 'following' ? (
            <button
              onClick={() => switchFeedMode('foryou')}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-black text-brand-foreground"
            >
              Go to For You
            </button>
          ) : (
            <button
              onClick={() => void refreshFeed()}
              disabled={refreshing}
              className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-60"
            >
              <RotateCw size={13} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Refreshing…' : 'Refresh feed'}
            </button>
          )}
        </div>
      </div>,
    )
  }

  const feedShellHeight = bannerHeight > 0 ? `calc(100dvh - ${bannerHeight}px)` : '100dvh'

  return (
    <main
      className={`bg-background text-foreground ${
        isFeedView
          ? 'relative flex flex-col overflow-hidden'
          : 'min-h-screen'
      }`}
      style={
        {
          ...(isFeedView ? { height: feedShellHeight } : {}),
          '--profile-accent': theme.accent,
          '--profile-bg': theme.bg,
          '--profile-text': theme.text,
        } as React.CSSProperties
      }
    >
      <div
        className={`mx-auto flex w-full max-w-[1500px] ${
          isFeedView ? 'min-h-0 flex-1 overflow-hidden' : 'min-h-screen'
        }`}
      >
        <Sidebar
          view={view}
          setView={handleNav}
          isArtist={isArtist}
          userName={user.username}
          userRole={user.role}
          onSignOut={() => {
            try {
              for (const mode of ['foryou', 'following'] as const) {
                sessionStorage.removeItem(`prod4me-feed:${user.id}:${mode}`)
              }
              sessionStorage.removeItem(`prod4me-feed:${user.id}`)
            } catch {
              // storage unavailable — sign out anyway
            }
            signOut({ callbackUrl: '/login' })
          }}
          isAdmin={isAdmin}
          unread={inboxBadge}
        />

        <section
          className={
            isFeedView
              ? 'relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
              : 'relative flex min-h-screen min-w-0 flex-1 flex-col'
          }
        >
          <Header
            onSelectUser={(u: SearchedUser) => {
              void openProfile(u.username)
            }}
            view={view}
            roleLabel={roleLabel}
            onOpenSettings={() => handleNav('settings')}
          />

          {view === 'viewed-profile' ? (
            profileUser ? (
              profileUser.role === 'PRODUCER' ? (
                <ProducerProfile
                isOwner={false}
                onBack={closeViewedProfile}
                banner={profileUser.bannerUrl ?? DEFAULT_BANNER}
                theme={resolveTheme(profileUser.theme)}
                bio={profileUser.bio ?? ''}
                userName={profileUser.username}
                avatarText={getInitials(profileUser.name)}
                avatarUrl={profileUser.avatarUrl}
                beats={profileBeats}
                playlists={profilePlaylists}
                followerCount={profileUser.followerCount ?? 0}
                followingCount={profileUser.followingCount ?? 0}
                following={Boolean(profileUser.isFollowing)}
                onOpenBeat={beatId => void openBeat(beatId)}
                onOpenFollowList={list => setFollowList({ username: profileUser.username, list })}
                onFollow={async () => {
                  // Prompt 13: real follows — optimistic toggle; the profile
                  // refreshes its own state on failure
                  const isFollowing = profileUser.isFollowing
                  try {
                    const res = await fetch(`/api/follows/${profileUser.id}`, {
                      method: isFollowing ? 'DELETE' : 'POST',
                    })
                    if (!res.ok) throw new Error()
                    setFollowedIds(current =>
                      isFollowing
                        ? current.filter(id => id !== profileUser.id)
                        : [...current, profileUser.id]
                    )
                    setProfileUser({
                      ...profileUser,
                      isFollowing: !isFollowing,
                      followerCount: Math.max(
                        0,
                        (profileUser.followerCount ?? 0) + (isFollowing ? -1 : 1)
                      ),
                    })
                  } catch {
                    showFeedToast('Follow failed. Try again.')
                  }
                }}
                onMessage={async () => {
                  const res = await fetch('/api/conversations', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ userId: profileUser.id }),
                  })
                  const data = await res.json()
                  if (!res.ok) return
                  setOpenConversation({ id: data.conversation.id, other: data.conversation.other })
                  leaveProfileView()
                  setInboxTab('messages')
                  if (isProducer) setProducerPanel('inbox')
                  pendingScrollRef.current = 'conversation-thread'
                  setView('dashboard')
                }}
              />
            ) : (
              <ArtistProfile
                isOwner={false}
                onBack={closeViewedProfile}
                tracks={[]}
                saved={[]}
                beats={profileBeats}
                library={[]}
                onPost={() => {}}
                onEdit={() => {}}
                banner={profileUser.bannerUrl ?? DEFAULT_BANNER}
                theme={resolveTheme(profileUser.theme)}
                bio={profileUser.bio ?? ''}
                userName={profileUser.username}
                avatarText={getInitials(profileUser.name)}
                avatarUrl={profileUser.avatarUrl}
                followerCount={profileUser.followerCount ?? 0}
                followingCount={profileUser.followingCount ?? 0}
                following={Boolean(profileUser.isFollowing)}
                onOpenBeat={beatId => void openBeat(beatId)}
                onOpenFollowList={list => setFollowList({ username: profileUser.username, list })}
                onFollow={async () => {
                  const isFollowing = profileUser.isFollowing
                  try {
                    const res = await fetch(`/api/follows/${profileUser.id}`, {
                      method: isFollowing ? 'DELETE' : 'POST',
                    })
                    if (!res.ok) throw new Error()
                    setFollowedIds(current =>
                      isFollowing
                        ? current.filter(id => id !== profileUser.id)
                        : [...current, profileUser.id]
                    )
                    setProfileUser({
                      ...profileUser,
                      isFollowing: !isFollowing,
                      followerCount: Math.max(
                        0,
                        (profileUser.followerCount ?? 0) + (isFollowing ? -1 : 1)
                      ),
                    })
                  } catch {
                    showFeedToast('Follow failed. Try again.')
                  }
                }}
                onMessage={async () => {
                  const res = await fetch('/api/conversations', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ userId: profileUser.id }),
                  })
                  const data = await res.json()
                  if (!res.ok) return
                  setOpenConversation({ id: data.conversation.id, other: data.conversation.other })
                  leaveProfileView()
                  setInboxTab('messages')
                  if (isProducer) setProducerPanel('inbox')
                  pendingScrollRef.current = 'conversation-thread'
                  setView('dashboard')
                }}
              />
            )
            ) : (
              <div className="mx-auto w-full min-w-0 max-w-5xl px-4 pb-28 pt-24 sm:px-5 md:px-12">
                <button
                  type="button"
                  onClick={closeViewedProfile}
                  className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-bold text-muted-foreground transition hover:bg-surface-2 hover:text-foreground"
                >
                  Back
                </button>
                {profileLoading ? (
                  <p className="mt-6 flex items-center gap-2 text-sm font-bold text-muted-foreground">
                    <Loader2 size={16} className="animate-spin" /> Loading profile…
                  </p>
                ) : (
                  <>
                    <h1 className="mt-6 break-words text-3xl font-black">{profileError ?? 'Profile unavailable'}</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                      This profile may not exist or the username may have changed.
                    </p>
                  </>
                )}
              </div>
            )
          ) : view === 'leaderboard' ? (
            <LeaderboardView
              isProducer={isProducer}
              onOpenBeat={beatId => {
                setView('feed')
                const index = feedBeats.findIndex(b => b.id === beatId)
                if (index >= 0) {
                  setIndex(index)
                  setProfileUser(null)
                }
              }}
              onOpenProducer={producerId => {
                const producer = producers.find(p => p.id === producerId)
                if (producer) void openProfile(producer.username)
              }}
            />
          ) : view === 'settings' ? (
            <SettingsView onClose={() => setView('feed')} focusSection={settingsFocus} isAdmin={isAdmin} />
          ) : view === 'dashboard' ? (
            isProducer ? (
              <div className="min-w-0 flex-1">
                {producerPanel === 'inbox' ? (
                  <InboxView
                    header={producerWorkspaceToggle}
                    tab={inboxTab}
                    setTab={setInboxTab}
                    notifications={notifications}
                    notificationsLoading={notificationsLoading}
                    unread={unread}
                    onMarkSeen={markNotificationsSeen}
                    onOpenNotification={openNotification}
                    meId={user.id}
                    onOpenBeat={beatId => void openBeat(beatId)}
                    onOpenProfile={username => void openProfile(username)}
                    openConversation={openConversation}
                    onOpenedConversation={() => setOpenConversation(null)}
                    onMessagesUnreadChange={setMessagesUnread}
                    messagesUnread={messagesUnread}
                  />
                ) : (
                  <Dashboard
                    header={producerWorkspaceToggle}
                    userName={user.name}
                    beats={myBeats}
                    openOffers={openOffers}
                    offersFilter={offersFilter}
                    onOffersFilterChange={setOffersFilter}
                    playlists={playlists}
                    onEditPrice={b => setEditPriceBeat(b)}
                    onEditPlaylist={p => setEditingPlaylist(p)}
                    onDeleteBeat={async b => {
                      const res = await fetch(`/api/beats/${b.id}`, { method: 'DELETE' })
                      const data = await res.json().catch(() => ({}))
                      if (!res.ok) {
                        window.alert(data.error ?? 'Could not delete the beat')
                        return
                      }
                      // the beat list comes from the server component — refresh re-syncs
                      router.refresh()
                    }}
                    payoutsReturn={payoutsReturn}
                    payoutsBank={payoutsBank}
                  />
                )}
              </div>
            ) : (
              // artists have no dashboard — this view is their inbox
              // (notifications + messages); offers live on their profile
              <InboxView
                tab={inboxTab}
                setTab={setInboxTab}
                notifications={notifications}
                notificationsLoading={notificationsLoading}
                unread={unread}
                onMarkSeen={markNotificationsSeen}
                onOpenNotification={openNotification}
                meId={user.id}
                onOpenBeat={beatId => void openBeat(beatId)}
                onOpenProfile={username => void openProfile(username)}
                openConversation={openConversation}
                onOpenedConversation={() => setOpenConversation(null)}
                onMessagesUnreadChange={setMessagesUnread}
                messagesUnread={messagesUnread}
              />
            )
          ) : (
            view === 'feed' &&
              (deepLinkLoading ? (
                <div className="mx-auto w-full max-w-md flex-1 px-5 pb-28 pt-24 text-center">
                  <h2 className="text-2xl font-black">Loading beat…</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Opening the shared beat.
                  </p>
                </div>
              ) : feedBeats.length > 0 ? (
                <FeedScroller
                  items={feedSlides}
                  index={index}
                  onIndexChange={setIndex}
                  chrome={feedChrome}
                  onRefresh={() => void refreshFeed()}
                  canPullToRefresh={index === 0 && !feedTag}
                  className="min-h-0 flex-1"
                />
              ) : feedMode === 'following' && !feedTag ? (
                // Prompt 13: Following tab empty states
                followedIds.length === 0 ? (
                  <div className="mx-auto w-full max-w-2xl flex-1 px-5 pb-28 pt-24 text-center">
                    <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-surface-2 text-brand">
                      <UserRoundPlus size={26} />
                    </div>
                    <h2 className="mt-5 text-2xl font-black">Follow producers to see their new beats here</h2>
                    {followingSuggestions.length > 0 && (
                      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {followingSuggestions.map(suggestion => (
                          <div
                            key={suggestion.id}
                            className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-surface p-4"
                          >
                            <Avatar text={suggestion.name} src={suggestion.avatarUrl} size="size-14" />
                            <div>
                              <p className="truncate text-sm font-black">{suggestion.name}</p>
                              <p className="text-xs text-muted-foreground">@{suggestion.username}</p>
                            </div>
                            {suggestion.coverUrl && (
                              <img
                                src={suggestion.coverUrl}
                                alt=""
                                className="h-16 w-full rounded-lg object-cover"
                              />
                            )}
                            <button
                              onClick={() => void toggleFollow(suggestion.id)}
                              className={`w-full rounded-xl py-2 text-xs font-black ${
                                followedIds.includes(suggestion.id)
                                  ? 'bg-surface-2 text-foreground'
                                  : 'bg-brand text-brand-foreground'
                              }`}
                            >
                              {followedIds.includes(suggestion.id) ? 'Following' : 'Follow'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {followedIds.length > 0 && (
                      <button
                        onClick={() => switchFeedMode('foryou')}
                        className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-black text-brand-foreground"
                      >
                        See their beats
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mx-auto w-full max-w-md flex-1 px-5 pb-28 pt-24 text-center">
                    <h2 className="text-2xl font-black">No new beats from people you follow yet</h2>
                    <button
                      onClick={() => switchFeedMode('foryou')}
                      className="mt-6 inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-xs font-black text-brand-foreground"
                    >
                      Go to For You
                    </button>
                  </div>
                )
              ) : !feedInitialized || feedLoading ? (
                <div className="mx-auto w-full max-w-md flex-1 px-5 pb-28 pt-24 text-center">
                  <h2 className="text-2xl font-black">Loading your feed…</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Personalizing your Discover page.
                  </p>
                </div>
              ) : (
                <div className="mx-auto w-full max-w-md flex-1 px-5 pb-28 pt-24 text-center">
                  <h2 className="text-2xl font-black">No beats yet</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {isArtist
                      ? 'Producers haven’t uploaded any beats yet. Check back soon.'
                      : 'Upload your first beat from the Upload tab to see it here.'}
                  </p>
                </div>
              ))
          )}

          {view === 'upload' && <UploadView />}
          {view === 'profile' &&
            (isArtist ? (
              <ArtistProfile
                tracks={tracks}
                saved={saved}
                beats={beats}
                library={libraryState}
                onPost={() => setPostOpen(true)}
                onEdit={() => setEdit(true)}
                offersFilter={offersFilter}
                onOffersFilterChange={setOffersFilter}
                banner={banner}
                theme={theme}
                bio={bio}
                userName={user.username}
                avatarText={avatarText}
                avatarUrl={avatar}
              />
            ) : (
              <ProducerProfile
                onEdit={() => setEdit(true)}
                banner={banner}
                theme={theme}
                bio={bio}
                userName={user.username}
                avatarText={avatarText}
                avatarUrl={avatar}
                beats={myBeats}
                onDeleteBeat={async b => {
                  const res = await fetch(`/api/beats/${b.id}`, { method: 'DELETE' })
                  const data = await res.json().catch(() => ({}))
                  if (!res.ok) {
                    window.alert(data.error ?? 'Could not delete the beat')
                    return
                  }
                  // beats come from the server component — refresh re-syncs
                  router.refresh()
                }}
                onEditBeat={b => setEditPriceBeat(b)}
                onEditPlaylist={p => setEditingPlaylist(p)}
                playlists={playlists}
                followerCount={user.followerCount ?? 0}
                followingCount={user.followingCount ?? 0}
                onOpenBeat={beatId => {
                  const index = myBeats.findIndex(b => b.id === beatId)
                  if (index >= 0) setPreview({ beats: myBeats, startIndex: index })
                  else void openBeat(beatId)
                }}
                onUpload={() => setView('upload')}
              />
            ))}

          {purchase && beat && (
            <PurchaseModal
              beat={beat}
              mode={purchase.mode}
              owned={[...ownedForBeat]}
              onClose={() => setPurchase(null)}
              onObtained={licenseType => {
                setLibraryState(prev => [
                  ...prev,
                  {
                    id: `local-${beat.id}-${licenseType}`,
                    licenseType,
                    pricePaidCents: 0,
                    createdAt: new Date().toISOString(),
                    beat: {
                      id: beat.id,
                      title: beat.title,
                      price: beat.price,
                      exclusivePriceCents: beat.exclusivePriceCents,
                      exclusiveSold: beat.exclusiveSold,
                      producer: beat.producer,
                      artUrl: beat.artUrl,
                      artPreset: beat.artPreset,
                    },
                  },
                ])
                router.refresh()
              }}
            />
          )}

          {editPriceBeat && (
            <BeatEditor
              beat={editPriceBeat}
              onClose={() => setEditPriceBeat(null)}
              onSaved={() => {
                setEditPriceBeat(null)
                router.refresh()
              }}
            />
          )}

          {editingPlaylist && (
            <PlaylistEditor
              playlist={editingPlaylist}
              allBeats={myBeats}
              onClose={() => setEditingPlaylist(null)}
              onChanged={() => router.refresh()}
            />
          )}

          {commentsOpen && beat && (
            <Comments
              beat={beat}
              comments={currentComments}
              draft={commentDraft}
              setDraft={setCommentDraft}
              error={commentError}
              onPost={postComment}
              onClose={() => setCommentsOpen(false)}
            />
          )}

          {postOpen && (
            <PostTrack
              saved={saved}
              beats={beats}
              onClose={() => setPostOpen(false)}
              onPublish={(track: any) => {
                setTracks(v => [...v, track])
                setPostOpen(false)
              }}
            />
          )}

          {edit && (
            <EditProfile
              theme={theme}
              setTheme={setTheme}
              banner={banner}
              setBanner={setBanner}
              bio={bio}
              setBio={setBio}
              avatar={avatar}
              avatarText={avatarText}
              setAvatar={setAvatar}
              onClose={() => {
                setEdit(false)
                router.refresh()
              }}
            />
          )}

          {shareBeat && (
            <ShareBeatModal
              beat={shareBeat}
              onClose={() => setShareBeat(null)}
              onSent={() => handleShare(shareBeat.id, shareBeat.producerId === user.id)}
            />
          )}

          {preview && (
            <PreviewOverlay
              beats={preview.beats}
              startIndex={preview.startIndex}
              onClose={() => setPreview(null)}
              onEditPrice={b => setEditPriceBeat(b)}
            />
          )}

          {followList && (
            <FollowListModal
              username={followList.username}
              list={followList.list}
              onClose={() => setFollowList(null)}
              onOpenProfile={username => {
                setFollowList(null)
                void openProfile(username)
              }}
            />
          )}
        </section>
      </div>

      <MobileNav
        view={view}
        setView={handleNav}
        isArtist={isArtist}
        unread={inboxBadge}
        isAdmin={isAdmin}
        inline={isFeedView}
      />

      {/* Prompt 12: feed toast (refresh failure / caught-up notice) */}
      {feedToast && (
        <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 lg:bottom-6">
          <p className="rounded-full border border-border bg-surface px-4 py-2.5 text-xs font-black text-foreground shadow-lg">
            {feedToast}
          </p>
        </div>
      )}
    </main>
  )
}
