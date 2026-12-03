'use client'

import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Landmark, Loader2 } from 'lucide-react'

/** Prompt 17: producer payouts (Stripe Connect) — shared client pieces. */

export type PayoutsStatus = 'NOT_STARTED' | 'PENDING' | 'ACTIVE' | 'ACTION_REQUIRED'

type PayoutsInfo = {
  status: PayoutsStatus
  stale: boolean
  stripeConfigured: boolean
  hasAccount: boolean
  feePercent: number
  earnings: { allTimeCents: number; allTimeSales: number; thisMonthCents: number; thisMonthSales: number }
}

/** "$25.00" — earnings always show cents. */
const formatAmount = (cents: number) => `$${(cents / 100).toFixed(2)}`

/** Loads GET /api/payouts/status (which re-checks the account with Stripe). */
export function usePayouts() {
  const [info, setInfo] = useState<PayoutsInfo | null>(null)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setError('')
    try {
      const res = await fetch('/api/payouts/status', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load payouts')
      setInfo(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payouts')
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { info, error, refresh, loaded: info !== null || error !== '' }
}

/** Starts (or continues) Stripe-hosted onboarding: POST /api/payouts/onboard → redirect. */
export async function startPayoutsOnboarding(): Promise<void> {
  const res = await fetch('/api/payouts/onboard', { method: 'POST' })
  const data = await res.json()
  if (!res.ok || !data.url) throw new Error(data.error ?? 'Could not start payout setup')
  window.location.assign(data.url)
}

function SetupButton({ label, className = '' }: { label: string; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await startPayoutsOnboarding()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not start payout setup')
            setBusy(false)
          }
        }}
        className={`flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground disabled:opacity-50 ${className}`}
      >
        {busy && <Loader2 size={14} className="animate-spin" />}
        {label}
      </button>
      {error && <p className="text-xs font-bold text-error">{error}</p>}
    </div>
  )
}

/** Upload screens: shown instead of publishing a paid beat before payouts are active. */
export function PayoutsRequiredNotice() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-brand/[.06] p-4">
      <div className="flex items-start gap-2">
        <Landmark size={16} className="mt-0.5 shrink-0 text-brand" />
        <div>
          <p className="text-sm font-black">Set up payouts to sell paid beats</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Buyers pay through Stripe, and your share goes straight to your bank. Free beats can be published now.
          </p>
        </div>
      </div>
      <SetupButton label="Set up payouts" />
    </div>
  )
}

const BADGE: Record<PayoutsStatus, { label: string; className: string }> = {
  NOT_STARTED: { label: 'Not set up', className: 'bg-surface-2 text-muted-foreground' },
  PENDING: { label: 'Pending review', className: 'bg-surface-2 text-foreground' },
  ACTIVE: { label: 'Active', className: 'bg-brand text-brand-foreground' },
  ACTION_REQUIRED: { label: 'Action needed', className: 'bg-error/15 text-error' },
}

const MAIN_BUTTON: Record<PayoutsStatus, string> = {
  NOT_STARTED: 'Set up payouts',
  PENDING: 'Continue setup',
  ACTION_REQUIRED: 'Continue setup',
  ACTIVE: 'Update details',
}

const DESCRIPTION: Record<PayoutsStatus, string> = {
  NOT_STARTED: 'Connect a bank account through Stripe to sell paid beats. Free beats work without it.',
  PENDING: 'Stripe is reviewing your details. Paid sales open as soon as it’s approved.',
  ACTION_REQUIRED: 'Stripe needs more information before you can receive payments.',
  ACTIVE: 'You can sell paid beats. Each sale is paid out to your bank through Stripe.',
}

/** Producer dashboard → Payouts card (top of the dashboard). */
export function PayoutsCard({ returning = false }: { returning?: boolean }) {
  const { info, error, refresh } = usePayouts()
  const [dashboardHidden, setDashboardHidden] = useState(false)
  const [dashboardBusy, setDashboardBusy] = useState(false)
  const [dashboardError, setDashboardError] = useState('')

  const openStripeDashboard = async () => {
    setDashboardBusy(true)
    setDashboardError('')
    try {
      const res = await fetch('/api/payouts/dashboard-link', { method: 'POST' })
      const data = await res.json()
      if (res.status === 501 || data.available === false) {
        setDashboardHidden(true)
        return
      }
      if (!res.ok || !data.url) throw new Error(data.error ?? 'Could not open the Stripe dashboard')
      window.location.assign(data.url)
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Could not open the Stripe dashboard')
    } finally {
      setDashboardBusy(false)
    }
  }

  const status = info?.status ?? 'NOT_STARTED'
  const badge = BADGE[status]

  return (
    <section className="mt-8 rounded-3xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Landmark size={16} className="text-brand" />
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Payouts</h2>
          {info && <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${badge.className}`}>{badge.label}</span>}
        </div>
        {info && info.stripeConfigured && (
          <div className="flex flex-wrap items-center gap-2">
            <SetupButton label={MAIN_BUTTON[status]} />
            {info.hasAccount && status !== 'NOT_STARTED' && !dashboardHidden && (
              <button
                type="button"
                onClick={() => void openStripeDashboard()}
                disabled={dashboardBusy}
                className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-black hover:bg-surface-2 disabled:opacity-50"
              >
                {dashboardBusy ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                Open Stripe dashboard
              </button>
            )}
          </div>
        )}
      </div>

      {!info && !error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={14} className="animate-spin" />
          {returning ? 'Checking your payout status with Stripe…' : 'Loading payouts…'}
        </p>
      )}
      {error && (
        <p className="mt-3 text-xs font-bold text-error">
          {error}{' '}
          <button onClick={() => void refresh()} className="underline underline-offset-2">
            Retry
          </button>
        </p>
      )}

      {info && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {info.stripeConfigured ? DESCRIPTION[status] : 'Payments aren’t configured on this server yet.'}
            {info.stale && ' (Couldn’t reach Stripe just now — showing the last known status.)'}
          </p>
          {dashboardError && <p className="mt-2 text-xs font-bold text-error">{dashboardError}</p>}

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-border bg-background p-3">
              <p className="text-xs font-bold text-muted-foreground">Earned this month</p>
              <p className="mt-1 text-xl font-black tabular-nums">{formatAmount(info.earnings.thisMonthCents)}</p>
              <p className="text-[11px] text-muted-foreground">
                {info.earnings.thisMonthSales} sale{info.earnings.thisMonthSales === 1 ? '' : 's'}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-background p-3">
              <p className="text-xs font-bold text-muted-foreground">Earned all time</p>
              <p className="mt-1 text-xl font-black tabular-nums">{formatAmount(info.earnings.allTimeCents)}</p>
              <p className="text-[11px] text-muted-foreground">
                {info.earnings.allTimeSales} sale{info.earnings.allTimeSales === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-muted-foreground">
            Earnings are after the {info.feePercent}% PROD4ME fee. Stripe sends payouts to your bank on your payout
            schedule.
          </p>
        </>
      )}
    </section>
  )
}
