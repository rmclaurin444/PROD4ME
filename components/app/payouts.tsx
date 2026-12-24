'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, ExternalLink, Info, Landmark, Loader2, X } from 'lucide-react'

/** Prompt 17: producer payouts (Stripe Connect) — shared client pieces. */

export type PayoutsStatus = 'NOT_STARTED' | 'PENDING' | 'ACTIVE' | 'ACTION_REQUIRED'

export type PayoutsBlocker = { code: string; message: string }

type PayoutsInfo = {
  status: PayoutsStatus
  stale: boolean
  stripeConfigured: boolean
  hasAccount: boolean
  /** False until the producer clicks the verification link. */
  emailVerified: boolean
  /**
   * Everything that would make onboarding fail, known before the click, so
   * the button can explain itself instead of erroring afterwards.
   */
  blockers: PayoutsBlocker[]
  canStart: boolean
  feePercent: number
  earnings: { allTimeCents: number; allTimeSales: number; thisMonthCents: number; thisMonthSales: number }
}

/** What Stripe asks a US producer for, so it isn't a surprise mid-flow. */
const STRIPE_ASKS_FOR = [
  'Your legal name and date of birth',
  'Your home address and phone number',
  'The last 4 digits of your SSN',
  'A bank account or debit card to be paid into',
]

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

/**
 * Make the current history entry deep-link back to the producer dashboard.
 * Stripe-hosted onboarding / Express dashboard / bank update open in this
 * tab; without this, browser Back reloads `/` and lands on the Discover feed
 * instead of the dashboard the producer came from.
 */
function rememberDashboardRoute() {
  try {
    const url = new URL(window.location.href)
    url.searchParams.delete('user')
    url.searchParams.set('view', 'dashboard')
    window.history.replaceState(null, '', `${url.pathname}${url.search}`)
  } catch {
    // history unavailable — nothing to preserve
  }
}

/** Starts (or continues) Stripe-hosted onboarding: POST /api/payouts/onboard → redirect. */
export async function startPayoutsOnboarding(): Promise<void> {
  const res = await fetch('/api/payouts/onboard', { method: 'POST' })
  const data = await res.json()
  if (!res.ok || !data.url) throw new Error(data.error ?? 'Could not start payout setup')
  rememberDashboardRoute()
  window.location.assign(data.url)
}

function SetupButton({
  label,
  className = '',
  blockers = [],
  hint,
}: {
  label: string
  className?: string
  /** When non-empty the button is disabled and the reasons are listed. */
  blockers?: PayoutsBlocker[]
  hint?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const blocked = blockers.length > 0
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy || blocked}
        title={blocked ? blockers.map(b => b.message).join(' ') : undefined}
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
      {!blocked && hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
      {blockers.map(b => (
        <p key={b.code} className="flex items-start gap-1.5 text-[11px] font-bold text-warning">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {b.message}
        </p>
      ))}
      {error && <p className="text-xs font-bold text-error">{error}</p>}
    </div>
  )
}

/**
 * Upload screens: shown instead of publishing a paid beat before payouts are
 * active. Takes `blockers` and `status` from the caller's usePayouts() rather
 * than loading them again — /api/payouts/status re-checks the account with
 * Stripe, so a second call here would mean a second Stripe round trip on
 * every upload screen.
 */
export function PayoutsRequiredNotice({
  blockers = [],
  status,
}: {
  blockers?: PayoutsBlocker[]
  status?: PayoutsStatus
}) {
  const resumable = status === 'PENDING' || status === 'ACTION_REQUIRED'

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-brand/[.06] p-4">
      <div className="flex items-start gap-2">
        <Landmark size={16} className="mt-0.5 shrink-0 text-brand" />
        <div>
          <p className="text-sm font-black">
            {resumable ? 'Finish setting up payouts to sell paid beats' : 'Set up payouts to sell paid beats'}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Buyers pay through Stripe, and your share goes straight to your bank. Free beats can be published now.
          </p>
        </div>
      </div>

      {/* Set expectations before sending them into Stripe's hosted flow. */}
      {blockers.length === 0 && !resumable && (
        <div className="rounded-xl border border-border bg-background/60 p-3">
          <p className="text-[11px] font-bold text-foreground">Stripe will ask you for:</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {STRIPE_ASKS_FOR.map(item => (
              <li key={item} className="text-[11px] text-muted-foreground">
                • {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      <SetupButton
        label={resumable ? 'Continue setup' : 'Set up payouts'}
        blockers={blockers}
        hint="Takes a few minutes · handled by Stripe · you can come back to it"
      />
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
  NOT_STARTED:
    'Connect a bank account through Stripe to sell paid beats — it takes a few minutes and you can stop and come back. Free beats work without it.',
  PENDING: 'Stripe is reviewing your details. Paid sales open as soon as it’s approved — nothing more to do for now.',
  ACTION_REQUIRED:
    'Stripe needs more information before you can receive payments. Continue setup to see exactly what’s missing.',
  ACTIVE: 'You can sell paid beats. Each sale is paid out to your bank through Stripe.',
}

/** Producer dashboard → Payouts card (top of the dashboard). */
export function PayoutsCard({ returning = false, openBankLink = false }: { returning?: boolean; openBankLink?: boolean }) {
  const { info, error, refresh } = usePayouts()
  const [dashboardHidden, setDashboardHidden] = useState(false)
  const [dashboardBusy, setDashboardBusy] = useState(false)
  const [dashboardError, setDashboardError] = useState('')
  const returnPolls = useRef(0)

  // Stripe may still be finishing verification when the producer returns from
  // hosted onboarding. Re-check the saved status for a minute while it is
  // PENDING so the card flips to Active/needs attention without a manual reload.
  useEffect(() => {
    if (!returning || info?.status !== 'PENDING') {
      if (info?.status !== 'PENDING') returnPolls.current = 0
      return
    }
    if (returnPolls.current >= 15) return
    const timer = setInterval(() => {
      returnPolls.current += 1
      if (returnPolls.current > 15) {
        clearInterval(timer)
        return
      }
      void refresh()
    }, 4000)
    return () => clearInterval(timer)
  }, [returning, info?.status, refresh])

  // Prompt 18: the change-bank flow returns to /?open=dashboard&payouts=bank.
  // The card re-checks everything on mount, so we only surface a note —
  // bouncing straight back into Stripe would trap the producer there.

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
      rememberDashboardRoute()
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
    <section id="payouts-card" className="mt-8 scroll-mt-24 rounded-3xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Landmark size={16} className="text-brand" />
          <h2 className="text-sm font-bold uppercase tracking-widest text-muted-foreground">Payouts</h2>
          {info && <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${badge.className}`}>{badge.label}</span>}
        </div>
        {info && info.stripeConfigured && (
          <div className="flex flex-wrap items-start gap-2">
            <SetupButton
              label={MAIN_BUTTON[status]}
              // STRIPE_NOT_CONFIGURED already shows in the description below.
              blockers={info.blockers.filter(b => b.code !== 'STRIPE_NOT_CONFIGURED')}
              hint={status === 'NOT_STARTED' ? 'Takes a few minutes · handled by Stripe' : undefined}
            />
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
      {openBankLink && info && (
        <p className="mt-2 text-xs font-bold text-muted-foreground">
          Back from Stripe — your bank account is refreshed below.
        </p>
      )}
      {returning && info?.status === 'PENDING' && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Loader2 size={12} className="animate-spin" /> Checking again automatically while Stripe reviews your details…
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

          {status === 'ACTIVE' && info.stripeConfigured ? (
            <PayoutsActive />
          ) : (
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
          )}
          {info.stripeConfigured && (
            <p className="mt-3 text-[11px] text-muted-foreground">
              <span className="font-bold text-foreground">Fees:</span> PROD4ME takes{' '}
              {info.feePercent.toLocaleString(undefined, { maximumFractionDigits: 2 })}% of each paid sale — it comes
              out of your share at the moment of the sale. Stripe&apos;s processing fees are covered by PROD4ME, and
              payouts go to your bank on your payout schedule.
            </p>
          )}
        </>
      )}
    </section>
  )
}

// ─── Prompt 18: balance, bank account, schedule, cash out, history ──────────

type BankAccount = {
  bankName: string | null
  last4: string | null
  status: string
  currency: string
  instantEligible: boolean
}

type PayoutsBalanceData = {
  availableCents: number
  pendingCents: number
  instantAvailableCents: number | null
  payoutSchedule: 'DAILY' | 'WEEKLY' | 'MANUAL'
  bank: BankAccount | null
  instantPayoutsEnabled: boolean
  testMode: boolean
}

type HistoryPayout = {
  id: string
  amountCents: number
  currency: string
  method: 'STANDARD' | 'INSTANT'
  status: 'PENDING' | 'IN_TRANSIT' | 'PAID' | 'FAILED' | 'CANCELED'
  arrivalDate: string | null
  failureMessage: string | null
  bankLast4: string | null
  createdAt: string
}

const BANK_BADGE: Record<string, { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-surface-2 text-muted-foreground' },
  validated: { label: 'Validated', className: 'bg-surface-2 text-foreground' },
  verified: { label: 'Verified', className: 'bg-brand/15 text-foreground' },
  errored: { label: 'Needs attention', className: 'bg-error/15 text-error' },
}

const SCHEDULES: Array<{ value: 'DAILY' | 'WEEKLY' | 'MANUAL'; label: string; detail: string }> = [
  { value: 'DAILY', label: 'Daily (automatic)', detail: 'Stripe sends your available balance to your bank every day.' },
  { value: 'WEEKLY', label: 'Weekly on Mondays (automatic)', detail: 'Stripe sends your balance to your bank every Monday.' },
  { value: 'MANUAL', label: 'Manual (I’ll cash out)', detail: 'Your money waits in your balance until you cash it out.' },
]

const STATUS_LABEL: Record<HistoryPayout['status'], string> = {
  PENDING: 'Pending',
  IN_TRANSIT: 'In transit',
  PAID: 'Paid',
  FAILED: 'Failed',
  CANCELED: 'Canceled',
}

function StatusChip({ status }: { status: HistoryPayout['status'] }) {
  const className =
    status === 'PAID'
      ? 'bg-brand/15 text-foreground'
      : status === 'FAILED'
        ? 'bg-error/15 text-error'
        : status === 'IN_TRANSIT'
          ? 'bg-surface-2 text-foreground'
          : 'bg-surface-2 text-muted-foreground'
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${className}`}>{STATUS_LABEL[status]}</span>
}

function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso))
}

/** Starts the Stripe-hosted change-bank-account flow. */
export async function startBankUpdate(): Promise<void> {
  const res = await fetch('/api/payouts/bank-link', { method: 'POST' })
  const data = await res.json()
  if (!res.ok || !data.url) throw new Error(data.error ?? 'Could not start the bank update')
  rememberDashboardRoute()
  window.location.assign(data.url)
}

/**
 * The ACTIVE part of the card: Stripe balance, bank account, payout
 * schedule, cash out, and payout history. Balance comes from
 * GET /api/payouts/balance (30s cached server-side); history from
 * /api/payouts/history, paged 20 at a time.
 */
function PayoutsActive() {
  const [balance, setBalance] = useState<PayoutsBalanceData | null>(null)
  const [balanceError, setBalanceError] = useState('')
  const [scheduleBusy, setScheduleBusy] = useState(false)
  const [scheduleError, setScheduleError] = useState('')
  const [cashOutOpen, setCashOutOpen] = useState(false)

  const loadBalance = useCallback(async () => {
    try {
      const res = await fetch('/api/payouts/balance', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load your balance')
      setBalanceError('')
      setBalance(data as PayoutsBalanceData)
    } catch (err) {
      setBalanceError(err instanceof Error ? err.message : 'Could not load your balance')
    }
  }, [])

  useEffect(() => {
    void loadBalance()
  }, [loadBalance])

  const chooseSchedule = async (schedule: 'DAILY' | 'WEEKLY' | 'MANUAL') => {
    if (!balance || balance.payoutSchedule === schedule) return
    setScheduleBusy(true)
    setScheduleError('')
    try {
      const res = await fetch('/api/payouts/schedule', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ schedule }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Stripe refused the schedule change')
      setBalance({ ...balance, payoutSchedule: data.payoutSchedule })
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : 'Stripe refused the schedule change')
    } finally {
      setScheduleBusy(false)
    }
  }

  const negative = balance !== null && balance.availableCents < 0
  const hasBank = balance !== null && balance.bank !== null
  const manual = balance?.payoutSchedule === 'MANUAL'

  const cashOutDisabledReason = !balance
    ? null
    : negative
      ? 'Your balance is negative from a refund.'
      : balance.availableCents < 100
        ? 'Nothing is available to cash out yet — recent sales clear after a few days.'
        : null

  return (
    <div>
      {balanceError && (
        <p className="mt-2 text-xs font-bold text-error">
          {balanceError}{' '}
          <button onClick={() => void loadBalance()} className="underline underline-offset-2">
            Retry
          </button>
        </p>
      )}

      {/* Balance */}
      {balance && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border bg-background p-3">
            <p className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
              Available now
              <Info
                size={12}
                className="text-muted-foreground/70"
                aria-label="Recent sales clear after a few days before you can cash out"
              />
              <span className="sr-only">Recent sales clear after a few days before you can cash out</span>
            </p>
            <p className={`mt-1 text-xl font-black tabular-nums ${negative ? 'text-error' : ''}`}>
              {formatAmount(balance.availableCents)}
            </p>
            <p className="text-[11px] text-muted-foreground">to your bank ending in {balance.bank?.last4 ?? '••••'}</p>
          </div>
          <div className="rounded-2xl border border-border bg-background p-3">
            <p
              className="flex items-center gap-1 text-xs font-bold text-muted-foreground"
              title="Recent sales clear after a few days before you can cash out"
            >
              Pending
              <Info size={12} className="text-muted-foreground/70" />
            </p>
            <p className="mt-1 text-xl font-black tabular-nums">{formatAmount(balance.pendingCents)}</p>
            <p className="text-[11px] text-muted-foreground">recent sales still clearing</p>
          </div>
        </div>
      )}

      {/* Negative balance (refunds after a cash-out; the platform covers it) */}
      {negative && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl border border-error/30 bg-error/[.06] p-3 text-xs font-bold text-error">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          You owe {formatAmount(Math.abs(balance!.availableCents))} from a refund. It’ll come out of your next sales.
        </p>
      )}

      {/* Bank account */}
      {balance && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-background p-3">
          <div className="flex items-center gap-2">
            <Landmark size={16} className="text-muted-foreground" />
            {hasBank ? (
              <>
                <p className="text-sm font-black">
                  {balance.bank!.bankName ?? 'Bank account'} · •••• {balance.bank!.last4 ?? '••••'}
                </p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                    (BANK_BADGE[balance.bank!.status] ?? BANK_BADGE.new!).className
                  }`}
                >
                  {(BANK_BADGE[balance.bank!.status] ?? BANK_BADGE.new!).label}
                </span>
              </>
            ) : (
              <p className="text-sm font-black">No bank account yet</p>
            )}
          </div>
          <BankUpdateButton label={hasBank ? 'Change bank account' : 'Add a bank account to get paid'} />
        </div>
      )}

      {/* Payout schedule */}
      {balance && hasBank && (
        <div className="mt-3 rounded-2xl border border-border bg-background p-3">
          <p className="text-xs font-bold text-muted-foreground">Payout schedule</p>
          <div className="mt-2 flex flex-col gap-1.5">
            {SCHEDULES.map(option => (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${
                  balance.payoutSchedule === option.value ? 'border-brand bg-brand/[.06]' : 'border-border'
                }`}
              >
                <input
                  type="radio"
                  name="payout-schedule"
                  checked={balance.payoutSchedule === option.value}
                  disabled={scheduleBusy}
                  onChange={() => void chooseSchedule(option.value)}
                  className="mt-0.5 accent-brand"
                />
                <span>
                  <span className="block text-sm font-black">{option.label}</span>
                  <span className="block text-[11px] text-muted-foreground">{option.detail}</span>
                </span>
              </label>
            ))}
          </div>
          {scheduleBusy && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Loader2 size={12} className="animate-spin" /> Updating with Stripe…
            </p>
          )}
          {scheduleError && <p className="mt-2 text-xs font-bold text-error">{scheduleError}</p>}
        </div>
      )}

      {/* Cash out (Manual schedule only) */}
      {balance && hasBank && manual && (
        <div className="mt-3">
          {cashOutDisabledReason ? (
            <div>
              <button
                type="button"
                disabled
                className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground opacity-50"
              >
                Cash out
              </button>
              <p className="mt-1 text-[11px] font-bold text-muted-foreground">{cashOutDisabledReason}</p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCashOutOpen(true)}
              className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground"
            >
              Cash out {formatAmount(balance.availableCents)}
            </button>
          )}
        </div>
      )}

      {/* Payout history */}
      <PayoutHistory />

      {cashOutOpen && balance && (
        <CashOutModal
          balance={balance}
          onClose={() => setCashOutOpen(false)}
          onDone={() => {
            setCashOutOpen(false)
            void loadBalance()
          }}
        />
      )}
    </div>
  )
}

/** Stripe-hosted bank add/change, with its own busy + error state. */
function BankUpdateButton({ label }: { label: string }) {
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
            await startBankUpdate()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not start the bank update')
            setBusy(false)
          }
        }}
        className="flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-xs font-black hover:bg-surface-2 disabled:opacity-50"
      >
        {busy && <Loader2 size={14} className="animate-spin" />}
        {label}
      </button>
      {error && <p className="text-xs font-bold text-error">{error}</p>}
    </div>
  )
}

/** Payout history: newest first, 20 per page, "Load more" for the next page. */
function PayoutHistory() {
  const [items, setItems] = useState<HistoryPayout[] | null>(null)
  const [error, setError] = useState('')
  const [cursor, setCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const load = useCallback(async (after: string | null) => {
    try {
      const res = await fetch(`/api/payouts/history${after ? `?cursor=${encodeURIComponent(after)}` : ''}`, {
        cache: 'no-store',
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load payout history')
      setError('')
      setItems(prev => (prev && after ? [...prev, ...(data.payouts as HistoryPayout[])] : (data.payouts as HistoryPayout[])))
      setCursor(data.nextCursor ?? null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payout history')
    }
  }, [])

  useEffect(() => {
    void load(null)
  }, [load])

  if (items !== null && items.length === 0 && !error) return null

  return (
    <div className="mt-3 rounded-2xl border border-border bg-background p-3">
      <p className="text-xs font-bold text-muted-foreground">Payout history</p>
      {error && <p className="mt-2 text-xs font-bold text-error">{error}</p>}
      {items && items.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {items.map(payout => (
            <li key={payout.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs">
              <span className="w-24 tabular-nums text-muted-foreground">{formatDay(payout.createdAt)}</span>
              <span className="font-black tabular-nums">{formatAmount(payout.amountCents)}</span>
              <span className="text-muted-foreground">{payout.method === 'INSTANT' ? 'Instant' : 'Standard'}</span>
              <StatusChip status={payout.status} />
              <span className="text-muted-foreground">
                {payout.status === 'FAILED'
                  ? (payout.failureMessage ?? 'Failed')
                  : payout.arrivalDate
                    ? `Arrives ${formatDay(payout.arrivalDate)}`
                    : ''}
              </span>
              {payout.bankLast4 && <span className="text-muted-foreground">•••• {payout.bankLast4}</span>}
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <button
          type="button"
          onClick={async () => {
            setLoadingMore(true)
            await load(cursor)
            setLoadingMore(false)
          }}
          disabled={loadingMore}
          className="mt-1 flex items-center gap-1.5 text-[11px] font-black text-muted-foreground underline underline-offset-2 disabled:opacity-50"
        >
          {loadingMore && <Loader2 size={12} className="animate-spin" />} Load more
        </button>
      )}
    </div>
  )
}

/** Cash-out confirmation: amount, destination, arrival, and the instant fee. */
function CashOutModal({
  balance,
  onClose,
  onDone,
}: {
  balance: PayoutsBalanceData
  onClose: () => void
  onDone: () => void
}) {
  const [amountDollars, setAmountDollars] = useState((balance.availableCents / 100).toFixed(2))
  const [method, setMethod] = useState<'standard' | 'instant'>('standard')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const instantAllowed =
    balance.instantPayoutsEnabled &&
    balance.bank?.instantEligible &&
    balance.instantAvailableCents !== null &&
    balance.instantAvailableCents >= 100

  const cents = Math.round(Number(amountDollars) * 100)
  const valid =
    Number.isFinite(cents) && cents >= 100 && cents <= (method === 'instant' ? balance.instantAvailableCents! : balance.availableCents)
  const overForInstant = method === 'instant' && cents > balance.instantAvailableCents!

  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/payouts/cash-out', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ amountCents: cents, method }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Cash out failed')
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cash out failed')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-scrim p-5">
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Cash out</p>
            <h2 className="mt-1 text-xl font-black">Send money to your bank</h2>
          </div>
          <button onClick={onClose} aria-label="Close cash out">
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3">
          <label className="text-xs font-bold text-muted-foreground">
            Amount (available: {formatAmount(balance.availableCents)})
            <input
              type="number"
              min={1}
              step={0.01}
              value={amountDollars}
              onChange={e => setAmountDollars(e.target.value)}
              className="input mt-1.5"
              inputMode="decimal"
            />
          </label>

          <div className="rounded-2xl border border-border bg-background p-3 text-xs">
            <p className="font-black">{balance.bank?.bankName ?? 'Your bank'} · •••• {balance.bank?.last4 ?? '••••'}</p>
            <p className="mt-0.5 text-muted-foreground">
              {method === 'instant'
                ? 'Instant payouts usually arrive within 30 minutes.'
                : 'Standard payouts usually arrive in 2 business days.'}
            </p>
          </div>

          {instantAllowed && (
            <div className="flex flex-col gap-1.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMethod('standard')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-xs font-black ${
                    method === 'standard' ? 'border-brand bg-brand/[.06]' : 'border-border'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('instant')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-xs font-black ${
                    method === 'instant' ? 'border-brand bg-brand/[.06]' : 'border-border'
                  }`}
                >
                  Instant
                </button>
              </div>
              {method === 'instant' && (
                <p className="text-[11px] text-muted-foreground">
                  Instant payouts arrive in about 30 minutes. Stripe charges a fee for instant payouts (typically 1% of
                  the amount). Available for instant: {formatAmount(balance.instantAvailableCents ?? 0)}.
                </p>
              )}
              {overForInstant && (
                <p className="text-xs font-bold text-error">
                  The amount is more than what’s available for an instant payout.
                </p>
              )}
            </div>
          )}
        </div>

        {error && <p className="mt-3 text-xs font-bold text-error">{error}</p>}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-full border border-border px-4 py-2.5 text-xs font-black hover:bg-surface-2"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !valid}
            className="flex-1 rounded-full bg-brand px-4 py-2.5 text-xs font-black text-brand-foreground disabled:opacity-50"
          >
            {busy && <Loader2 size={14} className="mr-1 inline animate-spin" />}
            Confirm {method === 'instant' ? 'instant' : 'standard'} payout
          </button>
        </div>
      </div>
    </div>
  )
}
