'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, MessageSquare } from 'lucide-react'

/**
 * Admin feedback tab: lists in-app + emailed feedback (GET /api/dev/feedback)
 * with a status filter, and triages rows (PATCH /api/dev/feedback/[id]).
 * Renders in every environment — feedback is a product surface.
 */

type FeedbackRow = {
  id: string
  source: 'APP' | 'EMAIL'
  message: string
  status: 'NEW' | 'TRIAGED' | 'RESOLVED'
  email: string | null
  author: string
  createdAt: string
}

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-warning/15 text-warning',
  TRIAGED: 'bg-brand/15 text-brand',
  RESOLVED: 'bg-success/15 text-success',
}

const FILTERS = ['all', 'NEW', 'TRIAGED', 'RESOLVED'] as const

export function FeedbackSection() {
  const [rows, setRows] = useState<FeedbackRow[] | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all')
  const [error, setError] = useState('')

  const load = useCallback(async (status: (typeof FILTERS)[number]) => {
    setError('')
    try {
      const res = await fetch(`/api/dev/feedback${status === 'all' ? '' : `?status=${status}`}`, { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load feedback')
      setRows(data.feedback)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load feedback')
    }
  }, [])

  useEffect(() => {
    void load(filter)
  }, [filter, load])

  async function setStatus(id: string, status: 'TRIAGED' | 'RESOLVED') {
    setRows(current =>
      current?.map(row => (row.id === id ? { ...row, status } : row)) ?? null
    )
    const res = await fetch(`/api/dev/feedback/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (!res.ok) {
      setError('Could not update the feedback status')
      void load(filter) // roll back the optimistic change
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-brand" />
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Feedback</h2>
        </div>
        <div className="flex gap-1">
          {FILTERS.map(name => (
            <button
              key={name}
              onClick={() => setFilter(name)}
              aria-pressed={filter === name}
              className={`rounded-full px-3 py-1 text-[10px] font-black ${
                filter === name ? 'bg-brand text-brand-foreground' : 'bg-surface-2 text-muted-foreground'
              }`}
            >
              {name === 'all' ? 'All' : name}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="mt-3 text-xs font-bold text-error">{error}</p>}

      {rows === null ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={14} className="animate-spin" /> Loading feedback…
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No feedback {filter === 'all' ? '' : `with status ${filter} `}yet.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {rows.map(row => (
            <div key={row.id} className="rounded-2xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-black ${
                      row.source === 'EMAIL' ? 'bg-brand/15 text-brand' : 'bg-surface-2 text-muted-foreground'
                    }`}
                  >
                    {row.source}
                  </span>
                  <span className="truncate text-xs font-black">{row.author}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {new Date(row.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {(['TRIAGED', 'RESOLVED'] as const).map(name => (
                    <button
                      key={name}
                      onClick={() => void setStatus(row.id, name)}
                      disabled={row.status === name}
                      className={`rounded-full px-2.5 py-0.5 text-[9px] font-black disabled:opacity-40 ${
                        row.status === name ? STATUS_STYLE[name] : 'bg-surface-2 text-muted-foreground'
                      }`}
                    >
                      {name === 'TRIAGED' ? 'Mark triaged' : 'Mark resolved'}
                    </button>
                  ))}
                </div>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-foreground/90">{row.message}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
