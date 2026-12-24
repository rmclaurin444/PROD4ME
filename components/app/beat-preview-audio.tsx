'use client'

import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { isAudioUnavailable } from '@/lib/audio-state'

function fmt(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * Custom-accessible preview player. Native <audio controls> shadow DOM traps
 * keyboard focus in WebKit, hiding the beat page's links; these plain button
 * and range controls keep every tab stop predictable.
 */
export function BeatPreviewAudio({ src, title }: { src: string; title: string }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [failed, setFailed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (isAudioUnavailable(audio)) setFailed(true)
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDuration(audio.duration)
    }
  }, [src])

  const syncDuration = () => {
    const d = audioRef.current?.duration
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) setDuration(d)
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

  const seek = (fraction: number) => {
    const audio = audioRef.current
    if (!audio || duration <= 0) return
    audio.currentTime = Math.max(0, Math.min(duration, fraction * duration))
    setCurrentTime(audio.currentTime)
  }

  return (
    <div>
      <audio
        ref={audioRef}
        preload="metadata"
        src={src}
        aria-label={`Preview ${title}`}
        onError={() => setFailed(true)}
        onCanPlay={() => {
          setFailed(false)
          syncDuration()
        }}
        onLoadedMetadata={syncDuration}
        onDurationChange={syncDuration}
        onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          disabled={failed}
          aria-label={playing ? `Pause preview ${title}` : `Play preview ${title}`}
          className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground hover:opacity-90 disabled:opacity-50"
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {playing ? 'Pause preview' : 'Play preview'}
        </button>
        <span className="text-xs font-bold tabular-nums text-muted-foreground">
          {fmt(currentTime)} / {fmt(duration)}
        </span>
        <input
          type="range"
          aria-label={`Seek preview ${title}`}
          min={0}
          max={100}
          step={1}
          value={duration > 0 ? Math.round((currentTime / duration) * 100) : 0}
          onChange={e => seek(Number(e.target.value) / 100)}
          disabled={failed || duration <= 0}
          className="min-h-6 min-w-28 flex-1 accent-brand disabled:opacity-50"
        />
      </div>
      {failed && (
        <p role="status" className="mt-2 text-sm font-semibold text-muted-foreground">
          Preview unavailable
        </p>
      )}
    </div>
  )
}
