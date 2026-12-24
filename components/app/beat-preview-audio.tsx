'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { isAudioUnavailable } from '@/lib/audio-state'
import type { PreviewStatusValue } from '@/lib/preview/config'

export function BeatPreviewAudio({
  src,
  title,
  status = 'READY',
}: {
  src: string
  title: string
  status?: PreviewStatusValue
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const playable = Boolean(src)

  // The <audio> is server-rendered and starts loading before hydration, so an
  // error can fire before onError is attached. After mount (and on src change),
  // read the element's own state to catch an error that was already missed.
  useEffect(() => {
    if (!playable) return
    if (isAudioUnavailable(audioRef.current)) setFailed(true)
  }, [src, playable])

  if (!playable) {
    return (
      <p role="status" className="text-sm font-semibold text-muted-foreground">
        {status === 'PENDING' ? 'Preview is processing…' : 'Preview unavailable'}
      </p>
    )
  }

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      void audio.play().catch(() => setFailed(true))
    } else {
      audio.pause()
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? `Pause preview ${title}` : `Play preview ${title}`}
          className="inline-flex min-h-9 items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground hover:opacity-90"
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {playing ? 'Pause preview' : 'Play preview'}
        </button>
      </div>
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={src}
        aria-label={`Preview ${title}`}
        onError={() => setFailed(true)}
        onCanPlay={() => setFailed(false)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        className="w-full"
      />
      {failed && (
        <p role="status" className="mt-2 text-sm font-semibold text-muted-foreground">
          Preview unavailable
        </p>
      )}
    </div>
  )
}
