'use client'

import { useEffect, useRef } from 'react'

/**
 * Adaptive visibility-aware polling for idle backoff: the callback returns
 * (or resolves to) true when it saw activity, which resets the delay to
 * `baseMs`. Empty polls double the delay up to `maxMs`.
 */
export function useAdaptivePoll(
  callback: () => boolean | Promise<boolean>,
  baseMs: number,
  maxMs: number,
  enabled: boolean,
) {
  const callbackRef = useRef(callback)

  useEffect(() => {
    callbackRef.current = callback
  })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let timer: number | null = null
    let idlePolls = 0

    const clear = () => {
      if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
      }
    }
    const schedule = () => {
      if (cancelled) return
      const delay = Math.min(baseMs * Math.pow(2, Math.min(idlePolls, 8)), maxMs)
      timer = window.setTimeout(run, delay)
    }
    const run = async () => {
      timer = null
      if (cancelled) return
      if (document.visibilityState === 'visible') {
        try {
          const active = await callbackRef.current()
          idlePolls = active ? 0 : Math.min(idlePolls + 1, 8)
        } catch {
          idlePolls = Math.min(idlePolls + 1, 8)
        }
      }
      schedule()
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        idlePolls = 0
        clear()
        void run()
      } else {
        clear()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    schedule()

    return () => {
      cancelled = true
      clear()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, baseMs, maxMs])
}

/**
 * Visibility-aware polling: calls `callback` every `intervalMs` while
 * `enabled` and the browser tab is visible; pauses in hidden tabs and
 * refreshes immediately when the tab becomes visible again.
 */
export function usePoll(callback: () => void, intervalMs: number, enabled: boolean) {
  const callbackRef = useRef(callback)

  useEffect(() => {
    callbackRef.current = callback
  })

  useEffect(() => {
    if (!enabled) return

    // fire immediately on mount — polls exist to keep data fresh, not to
    // delay the first load
    if (document.visibilityState === 'visible') callbackRef.current()

    let timer: number | null = null
    const start = () => {
      if (timer === null) timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') callbackRef.current()
      }, intervalMs)
    }
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer)
        timer = null
      }
    }

    start()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        callbackRef.current()
        start()
      } else {
        stop()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs])
}
