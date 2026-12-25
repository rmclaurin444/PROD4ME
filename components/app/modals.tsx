'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/app/ui'
import type { ShapedBeat } from '@/lib/beats'
export function Comments({ beat, comments, draft, setDraft, error, onPost, onClose }: any) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-5 md:items-center">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Beat comments</p>
            <h2 className="mt-1 text-2xl font-black">{beat.title}</h2>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="Close comments">
            <X />
          </button>
        </div>

        <div className="mt-6 flex max-h-72 flex-col gap-4 overflow-y-auto">
          {comments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No comments yet — be the first.</p>
          ) : (
            comments.map((comment: any, i: number) => (
              <div key={comment.id ?? `${comment.username}-${i}`} className="flex gap-3">
                <Avatar text={comment.avatar} />
                <div className="rounded-2xl bg-surface-2 px-4 py-3">
                  <p className="text-xs font-black">@{comment.username}</p>
                  <p className="mt-1 text-sm text-foreground/80">{comment.text}</p>
                </div>
              </div>
            ))
          )}
        </div>

        {error ? (
          <p className="mt-2 text-xs font-semibold text-error">{error}</p>
        ) : null}

        <div className="mt-6 flex gap-2">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) onPost()
            }}
            className="input"
            placeholder="Add a comment..."
            aria-label="Add a comment"
          />
          <Button onClick={onPost} aria-label="Post comment" className="bg-brand text-brand-foreground">
            <Send />
          </Button>
        </div>
      </div>
    </div>
  )
}

export function PostTrack({
  saved,
  beats,
  onClose,
  onPublish,
}: {
  saved: string[]
  beats: ShapedBeat[]
  onClose: () => void
  onPublish: (track: { title: string; url: string; beat: string; art: string | null }) => void
}) {
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [choice, setChoice] = useState(saved[0] ?? '')
  const beat = beats.find(b => b.id === choice) ?? beats[0]

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-scrim p-5">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-6">
        <div className="flex justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Artist mode</p>
            <h2 className="mt-1 text-2xl font-black">Post Your Track</h2>
          </div>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <label className="text-xs font-bold text-muted-foreground">
            Track title
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="input mt-2"
              placeholder="My finished song"
            />
          </label>
          <label className="text-xs font-bold text-muted-foreground">
            Song link
            <input
              value={url}
              onChange={e => setUrl(e.target.value)}
              className="input mt-2"
              placeholder="Spotify, YouTube, or SoundCloud URL"
            />
          </label>
          <label className="text-xs font-bold text-muted-foreground">
            Beat used
            <select value={choice} onChange={e => setChoice(e.target.value)} className="input mt-2">
              {(saved.length ? saved : beats.slice(0, 1).map(b => b.id)).map((id: string) => {
                const b = beats.find(x => x.id === id)
                if (!b) return null
                return (
                  <option key={id} value={id}>
                    {b.title} · {b.producer}
                  </option>
                )
              })}
            </select>
          </label>
        </div>

        <Button
          disabled={!title || !url || !beat}
          onClick={() => onPublish({ title, url, beat: beat.title, art: beat.artUrl })}
          className="mt-6 w-full bg-brand font-black text-brand-foreground"
        >
          <Check data-icon="inline-start" /> Publish to profile
        </Button>
      </div>
    </div>
  )
}
