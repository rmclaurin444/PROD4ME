'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

interface PlaybackGuardPlugin {
  enable(): Promise<{ enabled: boolean; capturing?: boolean; recording?: boolean }>
  addListener(
    eventName: 'captureStateChanged',
    listener: (event: { capturing?: boolean; recording?: boolean }) => void
  ): Promise<PluginListenerHandle>
}

const PlaybackGuard = registerPlugin<PlaybackGuardPlugin>('PlaybackGuard')

const CaptureBlockedContext = createContext(false)

/** True while the native shell reports an active screen recording. */
export function useCaptureBlocked(): boolean {
  return useContext(CaptureBlockedContext)
}

/**
 * Native-only (Capacitor) recording guard. On Android/iOS the native plugin
 * reports capture state; we immediately pause playback, block the UI with a
 * warning, and log the detection event for abuse review. Web is unchanged
 * because browsers cannot detect OS recorders.
 */
export function PlaybackGuardProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(false)
  const blockedRef = useRef(false)

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let handle: PluginListenerHandle | undefined

    const apply = (next: boolean) => {
      const wasBlocked = blockedRef.current
      blockedRef.current = next
      setBlocked(next)
      if (!next) return
      document.querySelectorAll('audio').forEach(audio => {
        try {
          audio.pause()
        } catch {
          // ignore detached/non-HTML media
        }
      })
      if (!wasBlocked) {
        void fetch('/api/playback/capture-event', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ platform: Capacitor.getPlatform() }),
        }).catch(() => {})
      }
    }

    async function init() {
      try {
        const state = await PlaybackGuard.enable()
        if (disposed) return
        apply(Boolean(state.capturing ?? state.recording))
        const listener = await PlaybackGuard.addListener('captureStateChanged', event => {
          apply(Boolean(event.capturing ?? event.recording))
        })
        if (disposed) await listener.remove()
        else handle = listener
      } catch (error) {
        console.warn('PlaybackGuard unavailable:', error)
      }
    }
    void init()

    return () => {
      disposed = true
      void handle?.remove()
    }
  }, [])

  return (
    <CaptureBlockedContext.Provider value={blocked}>
      {children}
      {blocked && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Screen recording detected"
          className="fixed inset-0 z-[10000] grid place-items-center bg-black/95 p-6 text-center text-white"
        >
          <div className="max-w-sm rounded-3xl border border-white/20 bg-black p-7 shadow-2xl">
            <p className="text-xs font-black uppercase tracking-widest text-brand">Recording detected</p>
            <h2 className="mt-2 text-2xl font-black">Playback paused</h2>
            <p className="mt-3 text-sm text-white/75">
              Stop screen recording to keep listening. Captured previews are traceable to your
              playback session.
            </p>
          </div>
        </div>
      )}
    </CaptureBlockedContext.Provider>
  )
}
