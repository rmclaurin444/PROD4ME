'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, CheckCircle2, Loader2, Search, ShieldCheck, TriangleAlert } from 'lucide-react'
import type { StaffRole } from '@/lib/admin'
import { AnalyticsSection } from '@/components/dev/analytics-section'
import { FeeSettingsSection } from '@/components/dev/fee-settings-section'

type Tab = 'search' | 'inbox' | 'analytics' | 'settings'
const cents = (value: number) => `$${(value / 100).toFixed(2)}`
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—')

type SearchResult = {
  users: {
    id: string
    email: string
    username: string
    name: string
    role: string
    emailVerified: boolean
    suspendedAt: string | null
    createdAt: string
  }[]
  beats: {
    id: string
    title: string
    visibility: string
    removedAt: string | null
    producerId: string
    producer: { username: string; email: string }
  }[]
  payments: {
    id: string
    amountCents: number
    status: string
    createdAt: string
    beat: { title: string }
    artist: { id: string; username: string; email: string }
  }[]
  feedback: {
    id: string
    userId: string | null
    source: string
    status: string
    topic: string | null
    message: string
    email: string | null
    fromAddress: string | null
    createdAt: string
  }[]
  totalUsers: number
  offset: number
  limit?: number
  hasMore: boolean
}

type ActionRow = {
  id: string
  actorEmail: string
  actorRole: string
  action: string
  targetType: string
  targetId: string
  reason: string | null
  evidenceNote: string | null
  userMessage: string | null
  result: string
  createdAt: string
}

type UserDetail = {
  id: string
  email: string
  username: string
  name: string
  role: string
  bio: string | null
  emailVerifiedAt: string | null
  phone: string | null
  phoneVerifiedAt: string | null
  suspendedAt: string | null
  suspendedBy: string | null
  suspensionReason: string | null
  stripeAccountId: string | null
  payoutsStatus: string
  payoutSchedule: string
  createdAt: string
  _count: { beats: number; payments: number; licenses: number; followers: number; following: number }
  payments: {
    id: string
    amountCents: number
    status: string
    licenseType: string
    createdAt: string
    beat: { id: string; title: string }
    producer: { id: string; username: string } | null
  }[]
  sales: {
    id: string
    amountCents: number
    status: string
    licenseType: string
    createdAt: string
    beat: { id: string; title: string }
    artist: { id: string; username: string }
  }[]
  beats: {
    id: string
    title: string
    visibility: string
    price: number
    createdAt: string
    removedAt: string | null
    removalReason: string | null
    _count: { licenses: number }
  }[]
  commentList: {
    id: string
    text: string
    createdAt: string
    removedAt: string | null
    removalReason: string | null
    beat: { id: string; title: string }
  }[]
  offersMade: { id: string; status: string; amountCents: number; createdAt: string; beat: { title: string } }[]
  offersReceived: { id: string; status: string; amountCents: number; createdAt: string; beat: { title: string } }[]
  feedback: {
    id: string
    source: string
    topic: string | null
    message: string
    status: string
    email: string | null
    fromAddress: string | null
    createdAt: string
  }[]
  emailLogs: { id: string; kind: string; refId: string; createdAt: string }[]
}

type FeedbackRow = {
  id: string
  userId: string | null
  source: string
  topic: string | null
  message: string
  status: string
  email: string | null
  author: string
  user: { id: string; username: string; name: string; suspended: boolean } | null
  createdAt: string
}

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-brand/15 text-brand',
  TRIAGED: 'bg-warning/15 text-warning',
  RESOLVED: 'bg-success/15 text-success',
}

export function AdminConsole({ role, email }: { role: StaffRole; email: string }) {
  const [tab, setTab] = useState<Tab>('search')
  const [initialUserId, setInitialUserId] = useState<string | null>(null)
  useEffect(() => {
    const userId = new URLSearchParams(window.location.search).get('user')
    if (userId) {
      setInitialUserId(userId)
      setTab('search')
    }
  }, [])
  const tabs: { id: Tab; label: string }[] = [
    { id: 'search', label: 'User search' },
    { id: 'inbox', label: 'Support inbox' },
    ...(role === 'ADMIN'
      ? [
          { id: 'analytics' as Tab, label: 'Analytics' },
          { id: 'settings' as Tab, label: 'Platform settings' },
        ]
      : []),
  ]

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-lg bg-brand text-brand-foreground">
              <ShieldCheck size={18} />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tighter">
                SUPPORT <span className="text-brand">CONSOLE</span>
              </h1>
              <p className="text-xs text-muted-foreground">
                {role === 'ADMIN' ? 'Admin' : 'Support staff'} · {email}
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <ArrowLeft size={13} />
            Back to app
          </Link>
        </header>

        <nav className="mt-6 flex flex-wrap gap-2" aria-label="Support console sections">
          {tabs.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-full px-4 py-2 text-xs font-black ${
                tab === item.id ? 'bg-brand text-brand-foreground' : 'border border-border bg-surface text-muted-foreground hover:bg-surface-2'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-6">
          {tab === 'search' && <SearchPanel role={role} initialUserId={initialUserId} />}
          {tab === 'inbox' && <InboxPanel />}
          {tab === 'analytics' && role === 'ADMIN' && <AnalyticsSection />}
          {tab === 'settings' && role === 'ADMIN' && <FeeSettingsSection />}
        </div>
      </div>
    </main>
  )
}

const SEARCH_PAGE_SIZE = 50

function SearchPanel({ role, initialUserId }: { role: StaffRole; initialUserId?: string | null }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialUserId ?? null)
  const requestId = useRef(0)
  const debounceRef = useRef<number | null>(null)
  useEffect(() => {
    if (initialUserId) setSelectedUserId(initialUserId)
  }, [initialUserId])

  const load = useCallback(async (q: string, offset: number, append: boolean, signal?: AbortSignal) => {
    const id = ++requestId.current
    if (append) setLoadingMore(true)
    else {
      setLoading(true)
      setSearching(true)
      setError('')
    }
    try {
      const params = new URLSearchParams({
        limit: String(SEARCH_PAGE_SIZE),
        offset: String(offset),
      })
      if (q) params.set('q', q)
      const res = await fetch(`/api/admin/search?${params.toString()}`, {
        cache: 'no-store',
        signal,
      })
      const body = (await res.json()) as SearchResult & { error?: string }
      if (!res.ok) throw new Error(body.error ?? 'Search failed')
      if (id !== requestId.current) return
      if (append) {
        setResults(prev =>
          prev
            ? {
                ...body,
                users: [...prev.users, ...body.users],
                beats: prev.beats,
                payments: prev.payments,
                feedback: prev.feedback,
              }
            : body
        )
      } else {
        setResults(body)
      }
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') return
      if (id !== requestId.current) return
      setError(err instanceof Error ? err.message : 'Search failed')
    } finally {
      if (id === requestId.current) {
        setLoading(false)
        setSearching(false)
        setLoadingMore(false)
      }
    }
  }, [])

  // Preload all accounts when the tab opens, then debounce each typed query
  // so matching users update as characters enter. Clearing restores the list.
  useEffect(() => {
    const controller = new AbortController()
    const q = query.trim()
    requestId.current += 1
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(
      () => void load(q, 0, false, controller.signal),
      q ? 200 : 0
    )
    return () => {
      controller.abort()
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current)
    }
  }, [query, load])

  const title = query.trim()
    ? `Matching users (${results?.totalUsers ?? 0})`
    : `All accounts (${results?.totalUsers ?? 0})`

  return (
    <div className="grid gap-6">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <form
          onSubmit={event => {
            event.preventDefault()
            if (debounceRef.current !== null) window.clearTimeout(debounceRef.current)
            void load(query.trim(), 0, false)
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3">
            <Search size={16} className="shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search users, beats, payments…"
              aria-label="Search users, beats, payments, and feedback"
              className="min-h-11 w-full bg-transparent text-sm outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-black text-brand-foreground disabled:opacity-40"
          >
            {searching && <Loader2 size={15} className="animate-spin" />}
            Search
          </button>
        </form>
        {error && <p className="mt-3 text-xs font-bold text-error">{error}</p>}
      </section>

      {loading && !results && (
        <section className="rounded-2xl border border-border bg-surface p-5">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={15} className="animate-spin" /> Loading accounts…
          </p>
        </section>
      )}

      {results && (
        <section className="rounded-2xl border border-border bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black uppercase tracking-widest text-muted-foreground">
              {title}
            </h2>
            {loading && <Loader2 size={14} className="animate-spin text-muted-foreground" />}
          </div>
          {results.users.length + results.beats.length + results.payments.length + results.feedback.length === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {query.trim() ? 'No accounts matched.' : 'No accounts yet.'}
            </p>
          )}
          <div className="mt-4 grid gap-5">
            {results.users.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Users</h3>
                <div className="mt-2 grid gap-2">
                  {results.users.map(user => (
                    <button
                      key={user.id}
                      type="button"
                      onClick={() => setSelectedUserId(user.id)}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-left text-sm hover:bg-surface-2 ${
                        selectedUserId === user.id ? 'border-brand' : 'border-border'
                      }`}
                    >
                      <span>
                        <b>@{user.username}</b> · {user.email}
                      </span>
                      <span className="flex flex-wrap gap-1.5 text-[10px] font-black uppercase">
                        <Badge>{user.role}</Badge>
                        {user.emailVerified ? <Badge tone="good">Verified</Badge> : <Badge tone="warn">Unverified</Badge>}
                        {user.suspendedAt && <Badge tone="bad">Suspended</Badge>}
                      </span>
                    </button>
                  ))}
                </div>
                {results.hasMore && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      Showing {results.users.length} of {results.totalUsers}
                    </p>
                    <button
                      type="button"
                      onClick={() => void load(query.trim(), results.users.length, true)}
                      disabled={loadingMore}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs font-black hover:border-brand disabled:opacity-50"
                    >
                      {loadingMore && <Loader2 size={13} className="animate-spin" />}
                      Load more
                    </button>
                  </div>
                )}
              </div>
            )}
            {results.beats.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Beats</h3>
                <div className="mt-2 grid gap-2">
                  {results.beats.map(beat => (
                    <button
                      key={beat.id}
                      type="button"
                      onClick={() => setSelectedUserId(beat.producerId)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-left text-sm hover:bg-surface-2"
                    >
                      <span>
                        <b>{beat.title}</b> · @{beat.producer.username}
                      </span>
                      <span className="flex gap-1.5">
                        <Badge>{beat.visibility}</Badge>
                        {beat.removedAt && <Badge tone="bad">Removed</Badge>}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {results.payments.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payments</h3>
                <div className="mt-2 grid gap-2">
                  {results.payments.map(payment => (
                    <button
                      key={payment.id}
                      type="button"
                      onClick={() => setSelectedUserId(payment.artist.id)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-left text-sm hover:bg-surface-2"
                    >
                      <span>
                        <b>{payment.beat.title}</b> · @{payment.artist.username} · {cents(payment.amountCents)}
                      </span>
                      <Badge>{payment.status}</Badge>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {results.feedback.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Support requests</h3>
                <div className="mt-2 grid gap-2">
                  {results.feedback.map(row => (
                    <button
                      key={row.id}
                      type="button"
                      disabled={!row.userId}
                      onClick={() => row.userId && setSelectedUserId(row.userId)}
                      className="rounded-xl border border-border p-3 text-left text-sm hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      <span className="flex flex-wrap gap-2">
                        <Badge>{row.source}</Badge>
                        <Badge>{row.status}</Badge>
                        {row.topic && <Badge>{row.topic}</Badge>}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {row.email ?? row.fromAddress} · {row.message}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {selectedUserId && <UserDetailPanel userId={selectedUserId} role={role} onClose={() => setSelectedUserId(null)} />}
    </div>
  )
}

function Badge({ children, tone }: { children: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  const cls =
    tone === 'good'
      ? 'bg-success/15 text-success'
      : tone === 'warn'
        ? 'bg-warning/15 text-warning'
        : tone === 'bad'
          ? 'bg-error/15 text-error'
          : 'bg-surface-2 text-muted-foreground'
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${cls}`}>{children}</span>
}

function UserDetailPanel({ userId, role, onClose }: { userId: string; role: StaffRole; onClose: () => void }) {
  const [detail, setDetail] = useState<UserDetail | null>(null)
  const [actions, setActions] = useState<ActionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [reason, setReason] = useState('')
  const [evidenceNote, setEvidenceNote] = useState('')
  const [userMessage, setUserMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, { cache: 'no-store' })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'Could not load user')
      setDetail(body.user as UserDetail)
      setActions(body.actions as ActionRow[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load user')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  async function run(action: string, targetId?: string) {
    setBusy(action + (targetId ?? ''))
    setNotice('')
    setError('')
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          targetId,
          reason: reason.trim() || undefined,
          evidenceNote: evidenceNote.trim() || undefined,
          userMessage: userMessage.trim() || undefined,
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'Action failed')
      setNotice(body.message ?? 'Done')
      setReason('')
      setEvidenceNote('')
      setUserMessage('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-widest text-brand">User 360</h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-lg px-2 text-xs font-bold text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          Close
        </button>
      </div>
      {loading && !detail ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={15} className="animate-spin" /> Loading user…
        </p>
      ) : error && !detail ? (
        <p className="mt-4 flex items-center gap-2 text-sm font-bold text-error">
          <TriangleAlert size={15} /> {error}
        </p>
      ) : detail ? (
        <div className="mt-4 grid gap-6">
          <div className="flex flex-wrap gap-2">
            <Badge>{detail.role}</Badge>
            {detail.emailVerifiedAt ? <Badge tone="good">Email verified</Badge> : <Badge tone="warn">Email unverified</Badge>}
            {detail.suspendedAt ? <Badge tone="bad">Suspended</Badge> : <Badge tone="good">Active</Badge>}
            {detail.phone && <Badge>Phone {detail.phoneVerifiedAt ? 'verified' : 'unverified'}</Badge>}
            {detail.payoutsStatus && <Badge>Payouts {detail.payoutsStatus}</Badge>}
            {detail.stripeAccountId && <Badge>Stripe {detail.stripeAccountId.slice(0, 14)}…</Badge>}
          </div>

          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <Info label="Name" value={detail.name} />
            <Info label="Username" value={`@${detail.username}`} />
            <Info label="Email" value={detail.email} />
            <Info label="User id" value={detail.id} />
            <Info label="Created" value={fmt(detail.createdAt)} />
            <Info label="Payout schedule" value={detail.payoutSchedule} />
            <Info label="Beats / licenses / payments" value={`${detail._count.beats} / ${detail._count.licenses} / ${detail._count.payments}`} />
            <Info label="Followers / following" value={`${detail._count.followers} / ${detail._count.following}`} />
            {detail.suspendedAt && <Info label="Suspended" value={`${fmt(detail.suspendedAt)} by ${detail.suspendedBy ?? '—'}: ${detail.suspensionReason ?? '—'}`} />}
          </dl>

          {notice && (
            <p className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/10 p-3 text-xs font-bold text-success">
              <CheckCircle2 size={15} /> {notice}
            </p>
          )}
          {error && <p className="rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-bold text-error">{error}</p>}

          <div className="rounded-xl border border-border bg-background p-4">
            <h3 className="text-xs font-black uppercase tracking-wider text-muted-foreground">Action details</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-bold text-muted-foreground sm:col-span-3">
                Internal reason / note (audit only)
                <textarea
                  value={reason}
                  onChange={event => setReason(event.target.value)}
                  rows={2}
                  className="input mt-1 w-full"
                  placeholder="Why this action is being taken"
                />
              </label>
              <label className="text-xs font-bold text-muted-foreground sm:col-span-3">
                Evidence note {role === 'ADMIN' ? '(optional for admins)' : '(required for support staff verification)'}
                <input
                  value={evidenceNote}
                  onChange={event => setEvidenceNote(event.target.value)}
                  className="input mt-1 w-full"
                  placeholder="Ticket #, screenshot note"
                />
              </label>
              <label className="text-xs font-bold text-muted-foreground sm:col-span-3">
                Optional message sent to user
                <textarea
                  value={userMessage}
                  onChange={event => setUserMessage(event.target.value)}
                  rows={2}
                  className="input mt-1 w-full"
                  placeholder="Included in the notification email when applicable"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <ActionButton
                label="Verify email"
                busy={busy === 'verify-email'}
                disabled={role !== 'ADMIN' && !evidenceNote.trim()}
                title={role === 'ADMIN' ? undefined : 'Requires an evidence note'}
                onClick={() => void run('verify-email')}
              />
              <ActionButton label="Resend verification" busy={busy === 'resend-verification'} onClick={() => void run('resend-verification')} />
              <ActionButton label="Resend receipt / sale notice" busy={busy === 'resend-receipt'} onClick={() => void run('resend-receipt')} />
              <ActionButton label="Clear rate limits" busy={busy === 'clear-rate-limits'} onClick={() => void run('clear-rate-limits')} />
              <ActionButton label="Force logout" busy={busy === 'force-logout'} onClick={() => void run('force-logout')} />
              <ActionButton label="Add internal note" busy={busy === 'add-note'} disabled={!reason.trim()} onClick={() => void run('add-note')} />
              {role === 'ADMIN' &&
                (detail.suspendedAt ? (
                  <ActionButton label="Unsuspend account" busy={busy === 'unsuspend'} onClick={() => void run('unsuspend')} />
                ) : (
                  <ActionButton
                    label="Suspend account"
                    tone="danger"
                    busy={busy === 'suspend'}
                    disabled={!reason.trim()}
                    title="Requires an internal reason"
                    onClick={() => void run('suspend')}
                  />
                ))}
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ListCard title={`Beats (${detail.beats.length})`}>
              {detail.beats.length === 0 && <Empty />}
              {detail.beats.map(beat => (
                <div key={beat.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-bold">{beat.title}</p>
                    <p className="text-muted-foreground">
                      {beat.visibility} · {beat._count.licenses} license(s) · {beat.removedAt ? `removed ${fmt(beat.removedAt)}` : 'live'}
                    </p>
                  </div>
                  {role === 'ADMIN' &&
                    (beat.removedAt ? (
                      <ActionButton label="Restore" busy={busy === 'restore-beat' + beat.id} onClick={() => void run('restore-beat', beat.id)} />
                    ) : (
                      <ActionButton label="Remove" tone="danger" busy={busy === 'remove-beat' + beat.id} disabled={!reason.trim()} onClick={() => void run('remove-beat', beat.id)} />
                    ))}
                </div>
              ))}
            </ListCard>

            <ListCard title={`Comments (${detail.commentList.length})`}>
              {detail.commentList.length === 0 && <Empty />}
              {detail.commentList.map(comment => (
                <div key={comment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-bold">“{comment.text}”</p>
                    <p className="text-muted-foreground">
                      on {comment.beat.title} · {comment.removedAt ? `removed ${fmt(comment.removedAt)}` : 'visible'}
                    </p>
                  </div>
                  {role === 'ADMIN' &&
                    (comment.removedAt ? (
                      <ActionButton label="Restore" busy={busy === 'restore-comment' + comment.id} onClick={() => void run('restore-comment', comment.id)} />
                    ) : (
                      <ActionButton label="Remove" tone="danger" busy={busy === 'remove-comment' + comment.id} disabled={!reason.trim()} onClick={() => void run('remove-comment', comment.id)} />
                    ))}
                </div>
              ))}
            </ListCard>

            <ListCard title={`Payments (${detail.payments.length})`}>
              {detail.payments.length === 0 && <Empty />}
              {detail.payments.map(payment => (
                <div key={payment.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                  <span>
                    <b>{payment.beat.title}</b> · {cents(payment.amountCents)} · {fmt(payment.createdAt)}
                  </span>
                  <Badge>{payment.status}</Badge>
                </div>
              ))}
            </ListCard>

            <ListCard title={`Sales (${detail.sales.length})`}>
              {detail.sales.length === 0 && <Empty />}
              {detail.sales.map(sale => (
                <div key={sale.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs">
                  <span>
                    <b>{sale.beat.title}</b> · @{sale.artist.username} · {cents(sale.amountCents)}
                  </span>
                  <Badge>{sale.status}</Badge>
                </div>
              ))}
            </ListCard>

            <ListCard title={`Support requests (${detail.feedback.length})`}>
              {detail.feedback.length === 0 && <Empty />}
              {detail.feedback.map(row => (
                <div key={row.id} className="rounded-xl border border-border p-3 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge>{row.source}</Badge>
                    <Badge>{row.status}</Badge>
                    {row.topic && <Badge>{row.topic}</Badge>}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap">{row.message}</p>
                  <p className="mt-1 text-muted-foreground">{fmt(row.createdAt)}</p>
                </div>
              ))}
            </ListCard>

            <ListCard title={`Offers (made ${detail.offersMade.length} / received ${detail.offersReceived.length})`}>
              {detail.offersMade.length + detail.offersReceived.length === 0 && <Empty />}
              {detail.offersMade.map(offer => (
                <div key={offer.id} className="flex justify-between rounded-xl border border-border p-3 text-xs">
                  <span>Made · {offer.beat.title} · {cents(offer.amountCents)}</span>
                  <Badge>{offer.status}</Badge>
                </div>
              ))}
              {detail.offersReceived.map(offer => (
                <div key={offer.id} className="flex justify-between rounded-xl border border-border p-3 text-xs">
                  <span>Received · {offer.beat.title} · {cents(offer.amountCents)}</span>
                  <Badge>{offer.status}</Badge>
                </div>
              ))}
            </ListCard>
          </div>

          <ListCard title={`Audit timeline (${actions.length})`}>
            {actions.length === 0 && <Empty />}
            {actions.map(action => (
              <div key={action.id} className="rounded-xl border border-border p-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>{action.action}</Badge>
                  <Badge tone={action.result === 'FAILED' ? 'bad' : 'good'}>{action.result}</Badge>
                  <span className="text-muted-foreground">
                    {action.actorEmail} ({action.actorRole}) · {fmt(action.createdAt)}
                  </span>
                </div>
                {action.reason && <p className="mt-1">Reason: {action.reason}</p>}
                {action.evidenceNote && <p className="mt-1">Evidence: {action.evidenceNote}</p>}
                {action.userMessage && <p className="mt-1 text-muted-foreground">User message: {action.userMessage}</p>}
              </div>
            ))}
          </ListCard>
        </div>
      ) : null}
    </section>
  )
}

function InboxPanel() {
  const [rows, setRows] = useState<FeedbackRow[]>([])
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (status) params.set('status', status)
      if (query.trim()) params.set('q', query.trim())
      const res = await fetch(`/api/admin/feedback?${params.toString()}`, { cache: 'no-store' })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error ?? 'Could not load support inbox')
      setRows(body.feedback as FeedbackRow[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load support inbox')
    } finally {
      setLoading(false)
    }
  }, [status, query])

  useEffect(() => {
    void load()
  }, [load])

  async function setRowStatus(id: string, next: string) {
    const res = await fetch(`/api/admin/feedback/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    })
    if (res.ok) setRows(current => current.map(row => (row.id === id ? { ...row, status: next } : row)))
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <input
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Search support requests…"
          aria-label="Search support requests"
          className="input min-h-11 min-w-[12rem] flex-1"
        />
        <select value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter by status" className="input min-h-11">
          <option value="">All statuses</option>
          <option value="NEW">New</option>
          <option value="TRIAGED">Triaged</option>
          <option value="RESOLVED">Resolved</option>
        </select>
      </div>
      {error && <p className="text-xs font-bold text-error">{error}</p>}
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={15} className="animate-spin" /> Loading support inbox…
        </p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-border bg-surface p-5 text-sm text-muted-foreground">No support requests match.</p>
      ) : (
        <div className="grid gap-3">
          {rows.map(row => (
            <article key={row.id} className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{row.source}</Badge>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${STATUS_STYLE[row.status] ?? 'bg-surface-2'}`}>
                  {row.status}
                </span>
                {row.topic && <Badge>{row.topic}</Badge>}
                <span className="text-xs text-muted-foreground">
                  {row.author} · {row.email ?? '—'} · {fmt(row.createdAt)}
                </span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm">{row.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {['NEW', 'TRIAGED', 'RESOLVED'].map(next => (
                  <button
                    key={next}
                    type="button"
                    disabled={row.status === next}
                    onClick={() => void setRowStatus(row.id, next)}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-black ${
                      row.status === next ? 'bg-brand text-brand-foreground' : 'border border-border text-muted-foreground hover:bg-surface-2'
                    }`}
                  >
                    {next === 'NEW' ? 'New' : next === 'TRIAGED' ? 'Triaged' : 'Resolved'}
                  </button>
                ))}
                {row.userId && (
                  <a href={`/admin?user=${encodeURIComponent(row.userId)}`} className="rounded-lg border border-border px-3 py-1.5 text-[11px] font-black hover:bg-surface-2">
                    Open user
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function ActionButton({
  label,
  onClick,
  busy,
  disabled,
  title,
  tone,
}: {
  label: string
  onClick: () => void
  busy?: boolean
  disabled?: boolean
  title?: string
  tone?: 'danger'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      title={title}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-black disabled:opacity-40 ${
        tone === 'danger'
          ? 'border border-error/40 text-error hover:bg-error/10'
          : 'border border-border bg-surface-2 hover:border-brand'
      }`}
    >
      {busy && <Loader2 size={13} className="animate-spin" />}
      {label}
    </button>
  )
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="truncate font-semibold">{value}</dd>
    </div>
  )
}

function ListCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <h3 className="text-xs font-black uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="mt-3 grid gap-2">{children}</div>
    </div>
  )
}

function Empty() {
  return <p className="text-xs text-muted-foreground/60">None.</p>
}
