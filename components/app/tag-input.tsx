'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

export function TagInput({
  value,
  onChange,
  max = 8,
  placeholder = 'Add tags with Enter or comma',
  suggestType,
}: {
  value: string[]
  onChange: (tags: string[]) => void
  max?: number
  placeholder?: string
  suggestType?: 'genre'
}) {
  const [draft, setDraft] = useState('')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  // Enter commits the typed draft; suggestions only get adopted when the user
  // explicitly navigates to one with the arrow keys (or clicks it). This keeps
  // tagging open-ended instead of forcing previously used tags on Enter.
  const [browsingSuggestions, setBrowsingSuggestions] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const q = draft.trim()
    if (q.length === 0) {
      setSuggestions([])
      return
    }

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/tags?q=${encodeURIComponent(q)}${suggestType ? `&type=${suggestType}` : ''}`,
        )
        if (res.ok) {
          const data = await res.json()
          const names: string[] = (data.tags ?? [])
            .map((t: any) => t.name as string)
            .filter((n: string) => !value.includes(n))
          setSuggestions(names)
          setBrowsingSuggestions(false)
          setHighlight(0)
          setOpen(names.length > 0)
        }
      } catch {
        setSuggestions([])
      }
    }, 200)

    return () => clearTimeout(timer)
  }, [draft, value])

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  const addTag = (raw: string) => {
    const name = raw.trim().toLowerCase()
    if (!name || value.includes(name) || value.length >= max) return
    onChange([...value, name])
    setDraft('')
    setSuggestions([])
    setOpen(false)
    setBrowsingSuggestions(false)
    // Keep keyboard focus in the editor when a suggested chip button (or the
    // Enter key) commits a tag; otherwise the removed button drops focus.
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const removeTag = (tag: string) => {
    onChange(value.filter(t => t !== tag))
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      if (browsingSuggestions && suggestions[highlight]) {
        addTag(suggestions[highlight])
      } else {
        addTag(draft)
      }
      return
    }

    if (e.key === 'Backspace' && draft.length === 0 && value.length > 0) {
      removeTag(value[value.length - 1])
      return
    }

    if (e.key === 'ArrowDown' && open && suggestions.length > 0) {
      e.preventDefault()
      setBrowsingSuggestions(true)
      setHighlight(h => Math.min(h + 1, suggestions.length - 1))
      return
    }

    if (e.key === 'ArrowUp' && open && suggestions.length > 0) {
      e.preventDefault()
      setBrowsingSuggestions(true)
      setHighlight(h => Math.max(h - 1, 0))
      return
    }

    if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div ref={containerRef} className="relative min-w-0 max-w-full">
      <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 focus-within:border-brand/70">
        {value.map(tag => (
          <span
            key={tag}
            className="flex items-center gap-1.5 rounded-full bg-brand/15 px-2.5 py-1 text-xs font-bold text-brand"
          >
            #{tag.replace(/\s+/g, '')}
            <button
              type="button"
              onClick={() => removeTag(tag)}
              aria-label={`Remove tag ${tag}`}
              className="grid size-6 shrink-0 place-items-center rounded-full hover:bg-brand/10 hover:text-foreground"
            >
              <X size={12} />
            </button>
          </span>
        ))}

        <input
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={value.length >= max ? 'Tag limit reached' : placeholder}
          readOnly={value.length >= max}
          aria-label="Add a tag"
          className="min-h-6 min-w-0 flex-1 bg-transparent py-0.5 text-sm font-semibold outline-none placeholder:text-muted-foreground read-only:cursor-not-allowed"
        />
      </div>

      {open && suggestions.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-xl border border-border bg-surface shadow-2xl">
          {suggestions.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onMouseDown={e => {
                  e.preventDefault()
                  addTag(s)
                }}
                className={`w-full px-3 py-2 text-left text-sm font-semibold ${
                  i === highlight ? 'bg-surface-2' : ''
                }`}
              >
                #{s.replace(/\s+/g, '')}
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-1.5 text-[11px] text-muted-foreground">
        {value.length}/{max} tags · Enter or comma to add
      </p>
    </div>
  )
}
