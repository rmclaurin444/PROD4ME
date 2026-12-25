'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Download, ExternalLink, Loader2, Pause, Play, Share2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BeatCover } from '@/components/app/beat-cover'
import { useDialogFocus } from '@/components/app/use-dialog-focus'
import type { ShapedBeat } from '@/lib/beats'
import { copyTextToClipboard } from '@/lib/clipboard'
import { STORY_MAX_SECONDS, storyMaxSeconds } from '@/lib/story-config'

function slugifyFile(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'beat'
  )
}

function formatSeconds(seconds: number): string {
  return `${seconds} second${seconds === 1 ? '' : 's'}`
}

/**
 * Instagram Story share flow: renders/fetches a cached 9:16 MP4 with the beat
 * audio embedded (plays once, no loop), lets the user pick how much of the
 * beat to include, then hands the MP4 to the OS share sheet where Instagram
 * appears as a target. Desktop/unsupported browsers fall back to Download +
 * Copy link instructions.
 */
export function ShareStoryModal({
  beat,
  onClose,
  onShared,
}: {
  beat: ShapedBeat
  onClose: () => void
  /** Called once per opened modal when the OS share succeeds or Copy link succeeds. */
  onShared?: (method: 'share' | 'copy') => void
}) {
  const maxDuration = storyMaxSeconds(beat.durationSec)
  const [duration, setDuration] = useState(maxDuration)
  const [attempt, setAttempt] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [canShareFiles, setCanShareFiles] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareError, setShareError] = useState('')
  const [copied, setCopied] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const countedRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  useDialogFocus(dialogRef, onClose)

  // Lock page scroll behind the modal.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  const storyLink = `${window.location.origin}/beats/${encodeURIComponent(beat.id)}?utm_source=instagram&utm_medium=story`
  const fileName = `${slugifyFile(beat.title)}-story-${duration}s.mp4`

  const markShared = (method: 'share' | 'copy') => {
    if (countedRef.current) return
    countedRef.current = true
    onShared?.(method)
  }

  // Fetch/render the selected duration. The response is a same-origin MP4 blob
  // so preview/download/Web Share do not depend on bucket CORS.
  useEffect(() => {
    const controller = new AbortController()
    let localUrl: string | null = null
    setLoading(true)
    setError('')
    setShareError('')
    setCopied(false)
    setDownloaded(false)
    setPreviewPlaying(false)
    setVideoBlob(null)
    setVideoUrl(previous => {
      if (previous) URL.revokeObjectURL(previous)
      return null
    })
    void (async () => {
      try {
        const res = await fetch(`/api/beats/${encodeURIComponent(beat.id)}/story`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ durationSec: duration }),
          signal: controller.signal,
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error ?? 'Could not prepare the Story video')
        }
        const blob = await res.blob()
        if (controller.signal.aborted) return
        localUrl = URL.createObjectURL(blob)
        setVideoBlob(blob)
        setVideoUrl(localUrl)
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError(err instanceof Error ? err.message : 'Could not prepare the Story video')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => {
      controller.abort()
      if (localUrl) URL.revokeObjectURL(localUrl)
    }
  }, [attempt, beat.id, duration])

  // Probe Web Share file support once the MP4 blob is ready.
  useEffect(() => {
    if (!videoBlob || typeof navigator === 'undefined') {
      setCanShareFiles(false)
      return
    }
    try {
      const supported =
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({
          files: [new File([videoBlob], 'story.mp4', { type: 'video/mp4' })],
        })
      setCanShareFiles(Boolean(supported))
    } catch {
      setCanShareFiles(false)
    }
  }, [videoBlob])

  const shareVideo = async () => {
    if (!videoBlob || sharing) return
    setShareError('')
    if (!canShareFiles) return
    const file = new File([videoBlob], fileName, { type: 'video/mp4' })
    setSharing(true)
    try {
      await navigator.share({ files: [file], title: beat.title })
      markShared('share')
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setShareError('Could not open the share sheet. Download the video and post it manually.')
      }
    } finally {
      setSharing(false)
    }
  }

  const downloadVideo = () => {
    if (!videoBlob) return
    const url = URL.createObjectURL(videoBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    setDownloaded(true)
  }

  const copyLink = async () => {
    if (copied) return
    setShareError('')
    const copiedOk = await copyTextToClipboard(storyLink)
    if (copiedOk) {
      setCopied(true)
      markShared('copy')
    } else {
      setShareError('Could not copy automatically. Select the link below and copy it manually.')
    }
  }

  const togglePreview = async () => {
    const video = videoRef.current
    if (!video) return
    setShareError('')
    if (!video.paused) {
      video.pause()
      return
    }
    try {
      video.muted = false
      await video.play()
    } catch {
      setShareError('Could not play the preview. Try again or download the MP4.')
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-scrim p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Share ${beat.title} to Instagram Story`}
        onClick={e => e.stopPropagation()}
        className="my-auto w-full max-w-3xl rounded-3xl border border-border bg-surface p-4 text-foreground shadow-2xl outline-none sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-widest text-brand">Instagram Story</p>
            <h2 className="mt-1 break-words text-2xl font-black">Share “{beat.title}”</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close story share"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 hover:bg-border"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 grid gap-4 md:mt-5 md:grid-cols-[minmax(0,210px)_minmax(0,1fr)] md:gap-5">
          <div className="flex flex-col items-center">
            <div className="relative aspect-[9/16] h-[min(290px,36vh)] max-w-full overflow-hidden rounded-2xl border border-border bg-black md:h-auto md:w-full md:max-w-[210px]">
              {videoUrl ? (
                <video
                  key={videoUrl}
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  preload="metadata"
                  aria-label={`Story video preview for ${beat.title}`}
                  onPlay={() => setPreviewPlaying(true)}
                  onPause={() => setPreviewPlaying(false)}
                  onEnded={() => setPreviewPlaying(false)}
                  className="size-full object-contain"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-3 text-center">
                  <BeatCover
                    artUrl={beat.artUrl}
                    artPreset={beat.artPreset}
                    title={beat.title}
                    className="absolute inset-0 opacity-40"
                  />
                  <div className="relative z-10 grid place-items-center text-white">
                    {loading ? (
                      <>
                        <Loader2 size={24} className="animate-spin" />
                        <p className="mt-2 text-xs font-bold">Preparing story clip…</p>
                        <p className="mt-1 text-[10px] text-white/75">First render may take up to ~30s</p>
                      </>
                    ) : (
                      <p className="text-xs font-bold">Story video unavailable</p>
                    )}
                  </div>
                </div>
              )}
              {loading && videoUrl && (
                <div className="absolute inset-0 grid place-items-center bg-black/60 text-white">
                  <Loader2 size={22} className="animate-spin" />
                </div>
              )}
            </div>
            {videoUrl && (
              <button
                type="button"
                onClick={() => void togglePreview()}
                aria-label={previewPlaying ? 'Pause story preview' : 'Play story preview'}
                className="mt-2 inline-flex min-h-11 w-full max-w-[210px] items-center justify-center gap-2 rounded-full bg-brand px-4 text-xs font-black text-brand-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {previewPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
                {previewPlaying ? 'Pause preview' : 'Play preview'}
              </button>
            )}
            <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
              1080 × 1920 · {duration}s · plays once, no loop
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <div className="rounded-2xl border border-border bg-background p-4">
              <label className="block text-xs font-black uppercase tracking-widest text-muted-foreground">
                How much of the beat to show
                <span className="ml-2 rounded-full bg-brand px-2 py-0.5 text-[10px] text-brand-foreground">
                  {formatSeconds(duration)}
                </span>
                <input
                  type="range"
                  min={1}
                  max={maxDuration}
                  step={1}
                  value={duration}
                  disabled={loading || sharing}
                  aria-label="Story length in seconds"
                  onChange={e => setDuration(Number(e.target.value))}
                  className="mt-2 h-11 w-full cursor-pointer accent-brand disabled:opacity-50"
                />
              </label>
              <p className="mt-2 text-xs text-muted-foreground">
                Choose 1–{maxDuration} seconds (up to {STORY_MAX_SECONDS}s max). The video ends when the audio
                ends and does not repeat.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[5, 10, 15, 20, 30]
                  .filter(seconds => seconds <= maxDuration)
                  .map(seconds => (
                    <button
                      key={seconds}
                      type="button"
                      disabled={loading || sharing}
                      onClick={() => setDuration(seconds)}
                      aria-pressed={duration === seconds}
                      className={`min-h-9 rounded-full border px-3 text-[11px] font-black ${
                        duration === seconds
                          ? 'border-brand bg-brand text-brand-foreground'
                          : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground'
                      } disabled:opacity-40`}
                    >
                      {seconds}s
                    </button>
                  ))}
                {maxDuration > 0 && duration !== maxDuration && (
                  <button
                    type="button"
                    disabled={loading || sharing}
                    onClick={() => setDuration(maxDuration)}
                    className="min-h-9 rounded-full border border-border bg-surface-2 px-3 text-[11px] font-black text-muted-foreground hover:text-foreground disabled:opacity-40"
                  >
                    Max {maxDuration}s
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-xl border border-error/30 bg-error/10 p-3 text-sm font-semibold text-error"
              >
                <span>{error.endsWith('.') ? error : `${error}.`}</span>
                <button
                  type="button"
                  onClick={() => setAttempt(value => value + 1)}
                  className="inline-flex min-h-9 items-center rounded-lg px-3 underline hover:bg-error/10 hover:text-foreground"
                >
                  Retry
                </button>
              </div>
            )}

            {!loading && !error && videoBlob && !canShareFiles && (
              <p className="rounded-xl border border-border bg-background p-3 text-xs text-muted-foreground">
                Direct sharing to apps is not available in this browser. Download the video, post it to your
                Instagram Story, then copy the link and add it as a link sticker in Instagram.
              </p>
            )}

            {shareError && (
              <p role="alert" className="rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-semibold text-error">
                {shareError}
              </p>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                onClick={() => void shareVideo()}
                disabled={!videoBlob || loading || sharing || !canShareFiles}
                className="bg-brand font-black text-brand-foreground disabled:opacity-50"
              >
                {sharing ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Share2 size={16} className="mr-2" />}
                {!loading && videoBlob && !canShareFiles
                  ? 'Use download + link below'
                  : 'Share to Instagram Story'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={downloadVideo}
                disabled={!videoBlob || loading}
                className="border-border font-black"
              >
                {downloaded ? <Check size={16} className="mr-2" /> : <Download size={16} className="mr-2" />}
                {downloaded ? 'Downloaded MP4' : 'Download MP4'}
              </Button>
            </div>

            <div className="rounded-2xl border border-border bg-background p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Story link</p>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  disabled={copied}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 text-[11px] font-black hover:bg-surface-2 disabled:cursor-default"
                >
                  {copied ? <Check size={13} /> : <ExternalLink size={13} />}
                  {copied ? 'Link copied' : 'Copy link'}
                </button>
              </div>
              <p className="mt-2 break-all rounded-lg bg-surface-2 px-2.5 py-2 font-mono text-[11px] text-muted-foreground select-all">
                {storyLink}
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                In Instagram, create a Story with the video, then tap the link sticker and paste this link.
                The beat plays once inside the video.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
