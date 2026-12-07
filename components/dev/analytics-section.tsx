'use client'

import type { ReactNode } from 'react'
import { useCallback, useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'

type DailyPoint = { date: string; count: number }

type PaymentRow = {
  id: string
  createdAt: string
  beatTitle: string
  buyer: string
  producer: string
  amountCents: number
  applicationFeeCents: number | null
  producerAmountCents: number | null
  status: 'SUCCEEDED' | 'REFUNDED'
  refundedAt: string | null
}

const cents2 = (cents: number) => `$${(cents / 100).toFixed(2)}`

/**
 * Prompt 17: admin-only Refund. Two clicks (Refund → Confirm refund) instead
 * of a browser dialog. POST /api/dev/payments/[id]/refund refunds through
 * Stripe (reversing the producer transfer and the platform fee) and revokes
 * the license.
 */
function RefundButton({ paymentId, onRefunded }: { paymentId: string; onRefunded: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refund = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/dev/payments/${encodeURIComponent(paymentId)}/refund`, { method: 'POST' })
      const body = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(body.error ?? `Refund failed (${res.status})`)
      onRefunded()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund failed')
      setConfirming(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {confirming ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refund()}
            disabled={busy}
            className="flex items-center gap-1 rounded-md bg-error px-2 py-1 text-[10px] font-black text-background disabled:opacity-50"
          >
            {busy && <Loader2 size={10} className="animate-spin" />}
            Confirm refund
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            disabled={busy}
            className="rounded-md border border-border px-2 py-1 text-[10px] font-black text-muted-foreground"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-md border border-error/40 px-2 py-1 text-[10px] font-black text-error hover:bg-error/10"
        >
          Refund
        </button>
      )}
      {error && <span className="max-w-[14rem] text-right text-[10px] font-bold text-error">{error}</span>}
    </div>
  )
}

function PaymentsTable({ rows, onRefunded }: { rows: PaymentRow[]; onRefunded: () => void }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Payments</h3>
      {rows.length === 0 ? (
        <p className="mt-4 text-center text-xs text-muted-foreground/60">No payments in range</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="pb-2 pr-2 font-bold">Date</th>
                <th className="pb-2 pr-2 font-bold">Beat</th>
                <th className="pb-2 pr-2 font-bold">Buyer → producer</th>
                <th className="pb-2 pr-2 text-right font-bold">Gross</th>
                <th className="pb-2 pr-2 text-right font-bold">Producer</th>
                <th className="pb-2 pr-2 text-right font-bold">Fee</th>
                <th className="pb-2 text-right font-bold" />
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className="border-t border-border align-middle">
                  <td className="whitespace-nowrap py-2 pr-2 text-muted-foreground">{row.createdAt.slice(0, 10)}</td>
                  <td className="max-w-[10rem] truncate py-2 pr-2 font-semibold">{row.beatTitle}</td>
                  <td className="py-2 pr-2 text-muted-foreground">
                    @{row.buyer} → @{row.producer}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2 text-right font-bold tabular-nums">{cents2(row.amountCents)}</td>
                  <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">
                    {row.producerAmountCents === null ? '—' : cents2(row.producerAmountCents)}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">
                    {row.applicationFeeCents === null ? '—' : cents2(row.applicationFeeCents)}
                  </td>
                  <td className="py-2 text-right">
                    {row.status === 'REFUNDED' ? (
                      <span className="rounded-md bg-surface-2 px-2 py-1 text-[10px] font-black text-muted-foreground">
                        Refunded
                      </span>
                    ) : (
                      <RefundButton paymentId={row.id} onRefunded={onRefunded} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[10px] text-muted-foreground/70">
            Refunds return the full amount: the producer&apos;s transfer is reversed and the platform fee refunded. The
            license is removed, so downloads stop. — = paid before Stripe Connect (no split).
          </p>
        </div>
      )}
    </div>
  )
}

type AnalyticsData = {
  range: string
  includeDev: boolean
  users: { total: number; producers: number; artists: number; newInRange: number }
  activeUsers: number
  beats: { total: number; newInRange: number }
  engagement: { streams: number; completions: number; likes: number; comments: number; saves: number; shares: number }
  commerce: {
    offersMade: number
    offerAcceptanceRate: number | null
    purchases: number
    freeClaims: number
    revenueCents: number
    producerEarningsCents: number
    platformFeesCents: number
    netPlatformRevenueCents: number
    refunds: number
  }
  payoutsStatusCounts: Record<'NOT_STARTED' | 'PENDING' | 'ACTIVE' | 'ACTION_REQUIRED', number>
  payouts: { sentCount: number; sentCents: number; failedCount: number; negativeProducers: number }
  recentPayments: PaymentRow[]
  series: { signups: DailyPoint[]; streams: DailyPoint[]; purchases: DailyPoint[] }
  topBeats: Array<{ id: string; title: string; producer: string; streams: number }>
  topProducers: Array<{ id: string; name: string; streams: number }>
  feedRefreshes: number
  stripeTestMode: boolean
  emailProvider: 'resend' | 'freeresend'
}

/** Admin-only: POST /api/dev/test-email sends a test message to the admin. */
function TestEmailButton() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  const send = async () => {
    setBusy(true)
    setResult(null)
    try {
      const res = await fetch('/api/dev/test-email', { method: 'POST' })
      const body = (await res.json()) as { sent?: boolean; message?: string; error?: string }
      if (!res.ok) throw new Error(body.error ?? `Send failed (${res.status})`)
      setResult({ ok: Boolean(body.sent), text: body.message ?? 'Done' })
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'Send failed' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void send()}
        disabled={busy}
        className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] font-black hover:text-brand disabled:opacity-50"
      >
        {busy && <Loader2 size={12} className="animate-spin" />}
        Send test email
      </button>
      {result && (
        <span className={`text-[11px] font-bold ${result.ok ? 'text-brand' : 'text-error'}`}>{result.text}</span>
      )}
    </div>
  )
}

const RANGES = ['7d', '30d', 'all'] as const

function dollars(cents: number): string {
  return `$${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`
}

function pct(rate: number | null): string {
  return rate === null ? '—' : `${Math.round(rate * 100)}%`
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-2xl font-black tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground/70">{sub}</p>}
    </div>
  )
}

/** Plain CSS bar chart — no chart library. */
function BarChart({ title, points }: { title: string; points: DailyPoint[] }) {
  const max = Math.max(1, ...points.map(p => p.count))
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {points.length === 0 ? (
        <p className="mt-6 text-center text-xs text-muted-foreground/60">No data in range</p>
      ) : (
        <div className="mt-3 flex h-28 items-end gap-1">
          {points.map(point => (
            <div key={point.date} className="group relative flex min-w-[6px] flex-1 items-end">
              <div
                className="w-full rounded-t-sm bg-brand/60 transition group-hover:bg-brand"
                style={{ height: `${Math.max(4, (point.count / max) * 100)}%` }}
              />
              <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 rounded bg-surface-2 px-1 text-[9px] font-black tabular-nums opacity-0 transition group-hover:opacity-100">
                {point.count}
              </span>
            </div>
          ))}
        </div>
      )}
      {points.length > 0 && (
        <div className="mt-1 flex justify-between text-[9px] tabular-nums text-muted-foreground/60">
          <span>{points[0].date.slice(5)}</span>
          <span>{points[points.length - 1].date.slice(5)}</span>
        </div>
      )}
    </div>
  )
}

function TopTable({
  title,
  rows,
}: {
  title: string
  rows: Array<{ key: string; primary: string; secondary: string; value: number }>
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-4 text-center text-xs text-muted-foreground/60">No streams in range</p>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {rows.map((row, index) => (
            <li key={row.key} className="flex items-center gap-2 text-xs">
              <span className="w-4 shrink-0 text-right font-black tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{row.primary}</span>
              <span className="hidden min-w-0 max-w-[40%] truncate text-muted-foreground sm:block">
                {row.secondary}
              </span>
              <span className="shrink-0 font-black tabular-nums">{row.value}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function AnalyticsSection() {
  const [range, setRange] = useState<'7d' | '30d' | 'all'>('7d')
  const [includeDev, setIncludeDev] = useState(false)
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/dev/analytics?range=${range}&includeDev=${includeDev ? '1' : '0'}`)
      const body = (await res.json()) as AnalyticsData & { error?: string }
      if (!res.ok) throw new Error(body.error ?? `Analytics failed (${res.status})`)
      setData(body)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analytics failed')
    } finally {
      setLoading(false)
    }
  }, [range, includeDev])

  useEffect(() => {
    void load()
  }, [load])

  return (
    <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-widest text-brand">Analytics</h2>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-muted-foreground">
            <input
              type="checkbox"
              checked={includeDev}
              onChange={e => setIncludeDev(e.target.checked)}
              className="accent-brand"
            />
            Include dev data
          </label>
          <div className="flex rounded-lg border border-border bg-surface-2 p-0.5">
            {RANGES.map(value => (
              <button
                key={value}
                onClick={() => setRange(value)}
                aria-pressed={range === value}
                className={`rounded-md px-2.5 py-1 text-[11px] font-black ${
                  range === value ? 'bg-brand text-brand-foreground' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-error/30 bg-error/10 p-3 text-xs font-bold text-error">
          {error}
        </p>
      )}

      {loading && !data ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={16} className="animate-spin" />
          Loading analytics…
        </div>
      ) : data ? (
        <>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              {data.includeDev ? 'Including' : 'Excluding'} dev-* seeded accounts · active = any engagement event ·{' '}
              <span className="font-bold text-foreground">
                Email: {data.emailProvider === 'freeresend' ? 'FreeResend' : 'Resend'}
              </span>
            </p>
            <TestEmailButton />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatCard
              label="Users"
              value={data.users.total.toLocaleString()}
              sub={`${data.users.producers} producers · ${data.users.artists} artists · +${data.users.newInRange} new`}
            />
            <StatCard label="Active users" value={data.activeUsers.toLocaleString()} sub="engaged in range" />
            <StatCard
              label="Beats"
              value={data.beats.total.toLocaleString()}
              sub={`+${data.beats.newInRange} uploaded`}
            />
            <StatCard label="Streams" value={data.engagement.streams.toLocaleString()} sub="STREAM events" />
            <StatCard
              label="Gross sales"
              value={dollars(data.commerce.revenueCents)}
              sub={`${data.commerce.purchases} purchases${data.stripeTestMode ? ' · Stripe test mode' : ''}`}
            />
          </div>

          {/* Prompt 17: revenue split + payout setup */}
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Producer earnings"
              value={dollars(data.commerce.producerEarningsCents)}
              sub="paid out through Stripe Connect"
            />
            <StatCard
              label="Platform fees"
              value={dollars(data.commerce.platformFeesCents)}
              sub={`${data.commerce.refunds} refunded (excluded)`}
            />
            <StatCard
              label="Net platform revenue"
              value={dollars(data.commerce.netPlatformRevenueCents)}
              sub="fees − estimated Stripe card fees (2.9% + 30¢) — Connect account and payout fees are billed separately by Stripe"
            />
            <StatCard
              label="Producers by payouts"
              value={data.payoutsStatusCounts.ACTIVE.toLocaleString()}
              sub={`active · ${data.payoutsStatusCounts.PENDING} pending · ${data.payoutsStatusCounts.ACTION_REQUIRED} action needed · ${data.payoutsStatusCounts.NOT_STARTED} not set up`}
            />
          </div>

          {/* Prompt 18: payout ledger */}
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Payouts sent"
              value={dollars(data.payouts.sentCents)}
              sub={`${data.payouts.sentCount} paid to banks`}
            />
            <StatCard
              label="Failed payouts"
              value={data.payouts.failedCount.toLocaleString()}
              sub={
                data.payouts.failedCount > 0 ? (
                  <a
                    href={data.stripeTestMode ? 'https://dashboard.stripe.com/test/payouts' : 'https://dashboard.stripe.com/payouts'}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                  >
                    open the Stripe Dashboard
                  </a>
                ) : (
                  'payout.failed events only'
                )
              }
            />
            <StatCard
              label="Negative balances"
              value={data.payouts.negativeProducers.toLocaleString()}
              sub="producers owing from refunds"
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard label="Completions" value={data.engagement.completions.toLocaleString()} />
            <StatCard label="Likes" value={data.engagement.likes.toLocaleString()} />
            <StatCard label="Comments" value={data.engagement.comments.toLocaleString()} />
            <StatCard label="Saves" value={data.engagement.saves.toLocaleString()} />
            <StatCard label="Shares" value={data.engagement.shares.toLocaleString()} />
            <StatCard label="Feed refreshes" value={data.feedRefreshes.toLocaleString()} />
            <StatCard
              label="Offers"
              value={data.commerce.offersMade.toLocaleString()}
              sub={`${pct(data.commerce.offerAcceptanceRate)} accepted · ${data.commerce.freeClaims} free claims`}
            />
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <BarChart title="Signups / day" points={data.series.signups} />
            <BarChart title="Streams / day" points={data.series.streams} />
            <BarChart title="Purchases / day" points={data.series.purchases} />
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <TopTable
              title="Top beats by streams"
              rows={data.topBeats.map(b => ({ key: b.id, primary: b.title, secondary: b.producer, value: b.streams }))}
            />
            <TopTable
              title="Top producers by streams"
              rows={data.topProducers.map(p => ({ key: p.id, primary: p.name, secondary: '', value: p.streams }))}
            />
          </div>

          <div className="mt-4">
            <PaymentsTable rows={data.recentPayments} onRefunded={() => void load()} />
          </div>
        </>
      ) : null}
    </section>
  )
}
