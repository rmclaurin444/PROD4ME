'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, Music4 } from 'lucide-react'
import { TagInput } from '@/components/app/tag-input'
import { MAX_GENRES } from '@/lib/genres'

/** Artist genre interests editor used from Settings. */
export function GenresSection({
  genres,
  onSaved,
}: {
  genres: string[]
  onSaved: (genres: string[]) => void
}) {
  const [selected, setSelected] = useState<string[]>(genres)
  const [popularGenres, setPopularGenres] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await fetch('/api/tags?type=genre')
        if (!res.ok) return
        const data = await res.json()
        if (cancelled) return
        setPopularGenres(
          ((data.tags ?? []) as { name: string }[]).map(t => t.name).slice(0, MAX_GENRES),
        )
      } catch {
        // popular chips are optional
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const dirty =
    selected.length !== genres.length || selected.some(genre => !genres.includes(genre))
  const suggestedGenres = popularGenres.filter(genre => !selected.includes(genre))

  const toggleGenre = (genre: string) => {
    setInfo('')
    setError('')
    const adding = !selected.includes(genre)
    setSelected(current =>
      current.includes(genre)
        ? current.filter(g => g !== genre)
        : current.length >= MAX_GENRES
          ? current
          : [...current, genre],
    )
    // Popular chips disappear once selected; move focus into the tag editor
    // instead of dropping it on the removed button.
    if (adding) {
      requestAnimationFrame(() => {
        sectionRef.current?.querySelector<HTMLInputElement>('input[aria-label="Add a tag"]')?.focus()
      })
    }
  }

  const save = async () => {
    if (!dirty || busy) return
    setBusy(true)
    setError('')
    setInfo('')
    try {
      const res = await fetch('/api/account/interests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ genres: selected }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save genres')
      const saved: string[] = Array.isArray(data.genres) ? data.genres : selected
      setSelected(saved)
      onSaved(saved)
      setInfo('Genres saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save genres')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section ref={sectionRef} id="genres" className="mt-6 rounded-3xl border border-border bg-surface p-6">
      <div className="flex items-center gap-2">
        <Music4 size={16} className="text-brand" />
        <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">
          Genres you&apos;re into
        </h2>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Up to {MAX_GENRES}. This shapes your Discover feed.
      </p>

      {suggestedGenres.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-bold text-muted-foreground">Popular on PROD4ME</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestedGenres.map(genre => (
              <button
                key={genre}
                type="button"
                onClick={() => toggleGenre(genre)}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-bold text-foreground/80 transition hover:border-brand/60 hover:text-brand"
              >
                <Music4 size={12} /> {genre}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4">
        <TagInput
          value={selected}
          onChange={value => {
            setInfo('')
            setError('')
            setSelected(value)
          }}
          max={MAX_GENRES}
          suggestType="genre"
          placeholder="Add a genre and press Enter"
        />
      </div>

      {error && <p className="mt-3 text-xs font-semibold text-error">{error}</p>}
      {info && <p className="mt-3 text-xs font-semibold text-success">{info}</p>}

      <button
        type="button"
        onClick={() => void save()}
        aria-disabled={busy || undefined}
        className={`mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground ${
          busy ? 'opacity-40' : ''
        }`}
      >
        {busy ? <Loader2 size={14} className="mx-auto animate-spin" /> : 'Save genres'}
      </button>
    </section>
  )
}
