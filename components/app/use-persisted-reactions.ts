'use client'

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'

type PendingReactionOp = 'LIKE' | 'UNLIKE' | 'SAVE' | 'UNSAVE'
type PendingReaction = { op: PendingReactionOp; count: number; token: string }
type PendingReactions = Record<string, PendingReaction>
type FeedMode = 'foryou' | 'following'

const pendingStorageKeyFor = (userId: string) => `prod4me:feed-pending:${userId}`

function persistPending(storageKey: string, pendingRef: { current: PendingReactions }, next: PendingReactions) {
  pendingRef.current = next
  try {
    if (Object.keys(next).length === 0) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, JSON.stringify(next))
  } catch {
    // storage full/unavailable — the network request still runs
  }
}

function queuePending(
  storageKey: string,
  pendingRef: { current: PendingReactions },
  tokenRef: { current: number },
  key: string,
  op: PendingReactionOp,
  count: number,
) {
  tokenRef.current += 1
  const token = `${tokenRef.current}`
  persistPending(storageKey, pendingRef, { ...pendingRef.current, [key]: { op, count, token } })
  return token
}

function settlePending(
  storageKey: string,
  pendingRef: { current: PendingReactions },
  key: string,
  token: string,
) {
  if (pendingRef.current[key]?.token !== token) return
  const next = { ...pendingRef.current }
  delete next[key]
  persistPending(storageKey, pendingRef, next)
}

async function sendReaction(options: {
  method: 'POST' | 'DELETE'
  beatId: string
  type: 'LIKE' | 'SAVE'
  key: string
  token: string
  withMetadata: boolean
  storageKey: string
  pendingRef: { current: PendingReactions }
  feedModeRef: { current: FeedMode }
  setLikeCounts: Dispatch<SetStateAction<Record<string, number>>>
  setSaveCounts: Dispatch<SetStateAction<Record<string, number>>>
}) {
  const {
    method,
    beatId,
    type,
    key,
    token,
    withMetadata,
    storageKey,
    pendingRef,
    feedModeRef,
    setLikeCounts,
    setSaveCounts,
  } = options
  try {
    const res = await fetch('/api/events', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        beatId,
        type,
        ...(withMetadata ? { metadata: { feed: feedModeRef.current } } : {}),
      }),
      keepalive: true,
    })
    if (!res.ok) return
    const data = await res.json().catch(() => ({}))
    if (type === 'LIKE' && typeof data.likes === 'number') {
      setLikeCounts(current => ({ ...current, [beatId]: data.likes }))
    } else if (type === 'SAVE' && typeof data.saves === 'number') {
      setSaveCounts(current => ({ ...current, [beatId]: data.saves }))
    }
    settlePending(storageKey, pendingRef, key, token)
  } catch {
    // keep pending; the next mount retries
  }
}

/**
 * Persisted optimistic LIKE/SAVE reactions.
 *
 * The server is authoritative on load (`initialLiked` / `initialSaved` come
 * from EngagementEvent rows), while a small localStorage journal covers the
 * fast-exit race: if the browser unloads before POST/DELETE reaches the
 * server, the desired state is replayed idempotently on the next mount.
 */
export function usePersistedReactions({
  userId,
  feedModeRef,
  liked,
  saved,
  setLiked,
  setSaved,
  setLikeCounts,
  setSaveCounts,
}: {
  userId: string
  feedModeRef: { current: FeedMode }
  liked: string[]
  saved: string[]
  setLiked: Dispatch<SetStateAction<string[]>>
  setSaved: Dispatch<SetStateAction<string[]>>
  setLikeCounts: Dispatch<SetStateAction<Record<string, number>>>
  setSaveCounts: Dispatch<SetStateAction<Record<string, number>>>
}) {
  const pendingRef = useRef<PendingReactions>({})
  const hydratedRef = useRef(false)
  const tokenRef = useRef(0)
  const storageKey = pendingStorageKeyFor(userId)

  useEffect(() => {
    if (hydratedRef.current) return
    hydratedRef.current = true

    let stored: PendingReactions = {}
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
            if (!value || typeof value !== 'object') continue
            const v = value as Partial<PendingReaction>
            if (
              (v.op === 'LIKE' || v.op === 'UNLIKE' || v.op === 'SAVE' || v.op === 'UNSAVE') &&
              typeof v.token === 'string' &&
              typeof v.count === 'number' &&
              Number.isFinite(v.count)
            ) {
              stored[key] = { op: v.op, token: v.token, count: Math.max(0, Math.floor(v.count)) }
            }
          }
        }
      }
    } catch {
      // corrupt/unavailable storage — fall back to server state
    }

    pendingRef.current = stored
    const entries = Object.entries(stored)
    if (entries.length === 0) return

    for (const [, entry] of entries) {
      const numeric = Number(entry.token)
      if (Number.isFinite(numeric) && numeric > tokenRef.current) tokenRef.current = numeric
    }

    const likeOverrides = entries.filter(([key]) => key.endsWith(':like'))
    const saveOverrides = entries.filter(([key]) => key.endsWith(':save'))

    if (likeOverrides.length > 0) {
      setLiked(current => {
        const next = new Set(current)
        for (const [key, entry] of likeOverrides) {
          const beatId = key.slice(0, -':like'.length)
          if (entry.op === 'LIKE') next.add(beatId)
          else next.delete(beatId)
        }
        return [...next]
      })
      setLikeCounts(current => {
        const next = { ...current }
        for (const [key, entry] of likeOverrides) {
          next[key.slice(0, -':like'.length)] = entry.count
        }
        return next
      })
    }

    if (saveOverrides.length > 0) {
      setSaved(current => {
        const next = new Set(current)
        for (const [key, entry] of saveOverrides) {
          const beatId = key.slice(0, -':save'.length)
          if (entry.op === 'SAVE') next.add(beatId)
          else next.delete(beatId)
        }
        return [...next]
      })
      setSaveCounts(current => {
        const next = { ...current }
        for (const [key, entry] of saveOverrides) {
          next[key.slice(0, -':save'.length)] = entry.count
        }
        return next
      })
    }

    // Replay still-pending ops. The API is idempotent and returns the
    // authoritative counters for reconciliation.
    for (const [key, entry] of entries) {
      const sep = key.lastIndexOf(':')
      if (sep <= 0) continue
      const beatId = key.slice(0, sep)
      const kind = key.slice(sep + 1)
      const common = {
        beatId,
        key,
        token: entry.token,
        storageKey,
        pendingRef,
        feedModeRef,
        setLikeCounts,
        setSaveCounts,
      }
      if (kind === 'like') {
        if (entry.op === 'LIKE') {
          void sendReaction({ ...common, method: 'POST', type: 'LIKE', withMetadata: true })
        } else if (entry.op === 'UNLIKE') {
          void sendReaction({ ...common, method: 'DELETE', type: 'LIKE', withMetadata: false })
        }
      } else if (kind === 'save') {
        if (entry.op === 'SAVE') {
          void sendReaction({ ...common, method: 'POST', type: 'SAVE', withMetadata: true })
        } else if (entry.op === 'UNSAVE') {
          void sendReaction({ ...common, method: 'DELETE', type: 'SAVE', withMetadata: false })
        }
      }
    }
    // Mount-only hydration; refs/setters are stable for this user session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey])

  const toggleLike = (targetBeatId: string, isOwn: boolean, currentCount: number) => {
    if (!targetBeatId) return
    const isLiked = liked.includes(targetBeatId)
    const nextCount = Math.max(0, currentCount + (isLiked ? -1 : 1))
    setLiked(v => (isLiked ? v.filter(i => i !== targetBeatId) : [...v, targetBeatId]))
    setLikeCounts(c => ({ ...c, [targetBeatId]: nextCount }))
    if (isOwn) return
    const key = `${targetBeatId}:like`
    const op = isLiked ? 'UNLIKE' : 'LIKE'
    const token = queuePending(storageKey, pendingRef, tokenRef, key, op, nextCount)
    void sendReaction({
      method: isLiked ? 'DELETE' : 'POST',
      beatId: targetBeatId,
      type: 'LIKE',
      key,
      token,
      withMetadata: !isLiked,
      storageKey,
      pendingRef,
      feedModeRef,
      setLikeCounts,
      setSaveCounts,
    })
  }

  const toggleSave = (targetBeatId: string, isOwn: boolean, currentCount: number) => {
    if (!targetBeatId) return
    const isSaved = saved.includes(targetBeatId)
    const nextCount = Math.max(0, currentCount + (isSaved ? -1 : 1))
    setSaved(v => (isSaved ? v.filter(i => i !== targetBeatId) : [...v, targetBeatId]))
    setSaveCounts(c => ({ ...c, [targetBeatId]: nextCount }))
    if (isOwn) return
    const key = `${targetBeatId}:save`
    const op = isSaved ? 'UNSAVE' : 'SAVE'
    const token = queuePending(storageKey, pendingRef, tokenRef, key, op, nextCount)
    void sendReaction({
      method: isSaved ? 'DELETE' : 'POST',
      beatId: targetBeatId,
      type: 'SAVE',
      key,
      token,
      withMetadata: !isSaved,
      storageKey,
      pendingRef,
      feedModeRef,
      setLikeCounts,
      setSaveCounts,
    })
  }

  return { toggleLike, toggleSave }
}
