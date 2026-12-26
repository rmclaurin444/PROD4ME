'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Loader2, Video, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDialogFocus } from '@/components/app/use-dialog-focus'
import { uploadWithProgress } from '@/lib/upload-client'
import { batchLimitWithExistingRows, MAX_YOUTUBE_BATCH } from '@/lib/youtube/limits'
import type { YouTubeImportView, YouTubePickerVideo } from '@/lib/youtube/types'

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function YouTubeImportDialog({
  open,
  existingBulkRows,
  onClose,
  onImportsCreated,
}: {
  open: boolean
  existingBulkRows: number
  onClose: () => void
  onImportsCreated: (imports: YouTubeImportView[]) => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)
  const [videos, setVideos] = useState<YouTubePickerVideo[]>([])
  const [channelTitle, setChannelTitle] = useState('')
  const [nextPageToken, setNextPageToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [notConnected, setNotConnected] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const loadPage = useCallback(
    async (pageToken?: string) => {
      if (pageToken) setLoadingMore(true)
      else {
        setLoading(true)
        setVideos([])
        setNextPageToken(null)
        setSelected(new Set())
        setRightsConfirmed(false)
        setSubmitError('')
      }
      setError('')
      setNotConnected(false)
      try {
        const url = pageToken
          ? `/api/youtube/videos?pageToken=${encodeURIComponent(pageToken)}`
          : '/api/youtube/videos'
        const res = await fetch(url, { cache: 'no-store' })
        const data = await res.json()
        if (!res.ok) {
          if (data.code === 'YOUTUBE_NOT_CONNECTED' || res.status === 401) {
            setNotConnected(true)
            return
          }
          throw new Error(data.error ?? 'Could not load YouTube videos')
        }
        setChannelTitle(data.channelTitle ?? '')
        setVideos(prev => {
          const seen = new Set((pageToken ? prev : []).map(v => v.videoId))
          const merged = pageToken ? [...prev] : []
          for (const video of (data.videos ?? []) as YouTubePickerVideo[]) {
            if (!seen.has(video.videoId)) {
              seen.add(video.videoId)
              merged.push(video)
            }
          }
          return merged
        })
        setNextPageToken(data.nextPageToken ?? null)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load YouTube videos')
      } finally {
        setLoading(false)
        setLoadingMore(false)
      }
    },
    [],
  )

  useEffect(() => {
    if (!open) return
    void loadPage()
  }, [open, loadPage])

  if (!open) return null

  const maxSelectable = Math.max(0, MAX_YOUTUBE_BATCH - existingBulkRows)
  const selectedVideos = videos.filter(video => selected.has(video.videoId))
  const hasReimport = selectedVideos.some(video => video.alreadyImported)
  const limitError = batchLimitWithExistingRows(existingBulkRows, selected.size)
  const canSubmit =
    selected.size > 0 &&
    rightsConfirmed &&
    !submitting &&
    !limitError &&
    selected.size <= maxSelectable

  const toggleVideo = (videoId: string) => {
    setSubmitError('')
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(videoId)) next.delete(videoId)
      else if (next.size + existingBulkRows < MAX_YOUTUBE_BATCH) next.add(videoId)
      return next
    })
  }

  const submit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    setSubmitError('')
    try {
      const res = await fetch('/api/youtube/imports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoIds: Array.from(selected),
          rightsConfirmed,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.code === 'YOUTUBE_NOT_CONNECTED') setNotConnected(true)
        throw new Error(data.error ?? 'Could not start import')
      }
      onImportsCreated(data.imports as YouTubeImportView[])
      onClose()
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not start import')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-scrim p-4 pb-24 lg:pb-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Import from YouTube"
        className="flex max-h-[calc(100dvh-8rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-border bg-surface outline-none lg:max-h-[85vh]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-xl font-black">
              <Video size={20} className="text-brand" /> Import from YouTube
            </h2>
            {channelTitle ? (
              <p className="mt-1 truncate text-xs text-muted-foreground">
                Connected channel: {channelTitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
          >
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {notConnected ? (
            <div className="rounded-2xl border border-border bg-surface-2/50 p-5 text-center">
              <p className="text-sm font-bold">Connect your YouTube channel to pick videos.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Only public videos from the connected channel can be imported.
              </p>
              <a
                href="/api/youtube/oauth/start"
                className="mt-4 inline-flex min-h-9 items-center rounded-xl bg-brand px-4 py-2 text-sm font-black text-brand-foreground"
              >
                Connect YouTube
              </a>
            </div>
          ) : loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-muted-foreground">
              <Loader2 className="animate-spin" size={16} /> Loading your uploads…
            </div>
          ) : error ? (
            <div className="rounded-xl border border-error/30 bg-error/10 p-3 text-sm font-semibold text-error">
              {error}
            </div>
          ) : videos.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No eligible public videos found. Videos must be public, not Shorts or live, and 8 minutes or shorter.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {videos.map(video => {
                const checked = selected.has(video.videoId)
                const atLimit = !checked && selected.size + existingBulkRows >= MAX_YOUTUBE_BATCH
                return (
                  <label
                    key={video.videoId}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 ${
                      checked ? 'border-brand/60 bg-brand/[.05]' : 'border-border'
                    } ${atLimit ? 'cursor-not-allowed opacity-50' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={atLimit || submitting}
                      onChange={() => toggleVideo(video.videoId)}
                      aria-label={`Select ${video.title}`}
                      className="size-4 shrink-0 accent-brand"
                    />
                    {video.thumbnailUrl ? (
                      <img
                        src={video.thumbnailUrl}
                        alt=""
                        className="h-12 w-20 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="h-12 w-20 shrink-0 rounded-lg bg-surface-2" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{video.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{formatDuration(video.durationSec)}</span>
                        {video.alreadyImported ? (
                          <span className="rounded-full border border-warning/50 px-2 py-0.5 font-bold text-warning">
                            Already imported
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </label>
                )
              })}
              {nextPageToken ? (
                <Button
                  type="button"
                  onClick={() => void loadPage(nextPageToken)}
                  disabled={loadingMore}
                  className="mx-auto mt-2 border border-border bg-surface-2 text-xs font-black text-foreground hover:bg-surface"
                >
                  {loadingMore ? <Loader2 className="mr-2 animate-spin" size={14} /> : null}
                  Load more
                </Button>
              ) : null}
            </div>
          )}
        </div>

        {!notConnected && !loading ? (
          <div className="shrink-0 border-t border-border px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-muted-foreground">
                {selected.size} selected · max {maxSelectable} remaining
              </span>
              {hasReimport ? (
                <span className="flex items-center gap-1 font-semibold text-warning">
                  <AlertTriangle size={13} /> Already imported videos will be imported again as new beats.
                </span>
              ) : null}
            </div>
            {limitError ? <p className="mt-1 text-xs font-semibold text-error">{limitError}</p> : null}
            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-surface-2/40 p-2.5 text-xs">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={e => setRightsConfirmed(e.target.checked)}
                disabled={submitting}
                className="mt-0.5 size-4 shrink-0 accent-brand"
              />
              <span>
                I own or control the rights to every selected beat and confirm I can publish it on PROD4ME.
              </span>
            </label>
            {submitError ? (
              <p className="mt-2 text-xs font-semibold text-error">{submitError}</p>
            ) : null}
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-border px-4 py-2 text-xs font-black hover:bg-surface-2 disabled:opacity-40"
              >
                Cancel
              </button>
              <Button
                type="button"
                onClick={() => void submit()}
                disabled={!canSubmit}
                className="bg-brand font-black text-brand-foreground disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 animate-spin" size={14} /> Starting import…
                  </>
                ) : (
                  <>
                    <Check className="mr-1" size={14} /> Import {selected.size || ''} video
                    {selected.size === 1 ? '' : 's'}
                  </>
                )}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

const FALLBACK_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
}

export function YouTubeFallbackUploader({
  importRecord,
  onUpdated,
}: {
  importRecord: YouTubeImportView
  onUpdated: (record: YouTubeImportView) => void
}) {
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')

  const upload = async (file: File) => {
    setError('')
    const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
    const contentType = file.type || FALLBACK_MIME[ext] || ''
    if (!FALLBACK_MIME[ext] && !contentType.startsWith('audio/') && contentType !== 'video/mp4') {
      setError('Drop an MP3, WAV or MP4 file.')
      return
    }
    setBusy(true)
    setProgress(0)
    try {
      const signRes = await fetch('/api/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'import-source',
          contentType: contentType || FALLBACK_MIME[ext],
          size: file.size,
        }),
      })
      const signData = await signRes.json()
      if (!signRes.ok) throw new Error(signData.error ?? 'Could not prepare upload')
      await uploadWithProgress(signData.uploadUrl, file, setProgress)
      const res = await fetch(`/api/youtube/imports/${importRecord.id}/fallback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceKey: signData.key }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send fallback file')
      onUpdated(data.import as YouTubeImportView)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallback upload failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 rounded-xl border border-warning/40 bg-warning/[.06] p-3">
      <p className="text-xs font-semibold text-error">
        {importRecord.errorMessage || 'YouTube download failed. Drop in your MP3, WAV or the video’s MP4 to continue.'}
      </p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Your title and artwork are kept. An MP4 is uploaded to a temporary private key and extracted by the worker.
      </p>
      <label className="relative mt-2 inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-black hover:bg-surface-2">
        <input
          type="file"
          accept="audio/mpeg,audio/wav,audio/x-wav,video/mp4,.mp3,.wav,.mp4"
          disabled={busy}
          aria-label={`Drop original file for ${importRecord.title}`}
          className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          onChange={e => {
            const picked = e.target.files?.[0]
            if (picked) void upload(picked)
            e.target.value = ''
          }}
        />
        {busy ? (
          <>
            <Loader2 className="mr-2 animate-spin" size={14} /> Uploading {progress}%…
          </>
        ) : (
          'Drop MP3, WAV or MP4'
        )}
      </label>
      {error ? <p className="mt-2 text-xs font-semibold text-error">{error}</p> : null}
    </div>
  )
}
