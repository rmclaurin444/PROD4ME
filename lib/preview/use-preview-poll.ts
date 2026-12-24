'use client'

import { useEffect, useRef } from 'react'
import type { PreviewStatusValue } from './config.ts'

export type PreviewPatch = {
  previewStatus: PreviewStatusValue
  audioUrl: string
}

/**
 * Poll the lightweight preview-status endpoint while any beat in the feed is
 * PENDING. Stops as soon as every beat reaches READY or FAILED, or the loaded
 * cards stop containing pending beats. The callback is kept in a ref so a
 * parent re-render does not reset the poll loop.
 */
export function usePreviewStatusPoll(
  beats: Array<{ id: string; previewStatus: PreviewStatusValue }>,
  onPatch: (updates: Record<string, PreviewPatch>) => void
): void {
  const callbackRef = useRef(onPatch)
  useEffect(() => {
    callbackRef.current = onPatch
  }, [onPatch])
  const pendingIds = beats
    .filter(beat => beat.previewStatus === 'PENDING')
    .map(beat => beat.id)
  const key = pendingIds.slice(0, 100).join(',')

  useEffect(() => {
    if (!key) return
    let cancelled = false
    let timer: number | undefined
    const ids = key.split(',')

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/beats/preview-status?ids=${encodeURIComponent(ids.join(','))}`,
          { cache: 'no-store' }
        )
        if (res.ok) {
          const data = (await res.json()) as {
            statuses?: Record<string, PreviewPatch>
          }
          if (!cancelled && data.statuses && Object.keys(data.statuses).length > 0) {
            callbackRef.current(data.statuses)
          }
        }
      } catch {
        // keep polling on transient network failures
      }
      if (!cancelled) timer = window.setTimeout(poll, 2500)
    }

    timer = window.setTimeout(poll, 1000)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [key])
}
