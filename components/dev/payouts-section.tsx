'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Landmark, Loader2, Check } from 'lucide-react'

/**
 * Payouts tooling (dev panel, admin only). Stripe hosts Connect onboarding
 * and needs a public HTTPS return URL, so a producer cannot reach ACTIVE on a
 * dev machine. These buttons set the states the app gates on — see
 * app/api/dev/payouts/route.ts, which re-checks admin access server-side.
 */

type DevUser = {
  id: string
  email: string
  username: string | null
  role: string
  emailVerified: boolean
  payoutsStatus: 'NOT_STARTED' | 'PENDING' | 'ACTIVE' | 'ACTION_REQUIRED'
  stripeAccountId: string | null
  devAccount: boolean
  beats: number
}

type Context = { appUrl: string; appUrlProblem: string | null; stripeConfigured: boolean }

const STATUS_STYLE: Record<DevUser['payoutsStatus'], string> = {
  NOT_STARTED: 'bg-surface-2 text-muted-foreground',
  PENDING: 'bg-surface-2 text-foreground',
  ACTIVE: 'bg-brand text-brand-foreground',
  ACTION_REQUIRED: 'bg-error/15 text-error',
}

export function PayoutsDevSection() {
  const [users, setUsers] = useState<DevUser[] | null>(null)
  const [context, setContext] = useState<Context | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busyId, setBusyId] = useState('')
  const [producersOnly, setProducersOnly] = useState(true)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dev/payouts', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load payout states')
      setUsers(data.users as DevUser[])
      setContext(data.context as Context)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load payout states')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (userId: string, action: string) => {
    setBusyId(userId + action)
    setError('')
    setNote('')
    try {
      const res = await fetch('/api/dev/payouts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userId, action }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Action failed')
      setNote(data.note ?? 'Done.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed')
    } finally {
      setBusyId('')
    }
  }

  const shown = (users ?? []).filter(u => !producersOnly || u.role === 'PRODUCER')

  return (
    <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
      <div className="flex items-center gap-2">
        <Landmark size={16} className="text-brand" />
        <h2 className="text-sm font-bold uppercase tracking-widest text-brand">Payouts (dev)</h2>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Stripe hosts Connect onboarding and needs a public HTTPS return URL, so producers can&apos;t finish
        payout setup on localhost. Use these to reach the states the app gates on.
      </p>

      {context && (
        <div className="mt-3 flex flex-col gap-1 rounded-2xl border border-border bg-background p-3 text-[11px]">
          <p>
            <span className="font-bold">APP_URL:</span> <span className="tabular-nums">{context.appUrl}</span>
          </p>
          <p>
            <span className="font-bold">Stripe:</span>{' '}
            {context.stripeConfigured ? 'configured' : 'not configured (STRIPE_SECRET_KEY unset)'}
          </p>
          {context.appUrlProblem ? (
            <p className="flex items-start gap-1.5 text-warning">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              {context.appUrlProblem}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <Check size={12} className="shrink-0" /> Real Stripe onboarding can be started from this URL.
            </p>
          )}
        </div>
      )}

      {error && <p className="mt-3 text-xs font-bold text-error">{error}</p>}
      {note && <p className="mt-3 rounded-2xl border border-border bg-background p-3 text-xs">{note}</p>}

      {!users && !error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={14} className="animate-spin" /> Loading accounts…
        </p>
      )}

      {users && (
        <>
          <label className="mt-4 flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <input type="checkbox" checked={producersOnly} onChange={e => setProducersOnly(e.target.checked)} />
            Producers only ({users.filter(u => u.role === 'PRODUCER').length} of {users.length})
          </label>

          <div className="mt-3 flex flex-col gap-2">
            {shown.map(u => (
              <div key={u.id} className="rounded-2xl border border-border bg-background p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black">{u.username ?? u.email}</span>
                  <span className="text-[11px] text-muted-foreground">{u.email}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${STATUS_STYLE[u.payoutsStatus]}`}>
                    {u.payoutsStatus}
                  </span>
                  {!u.emailVerified && (
                    <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-black text-warning">
                      email unverified
                    </span>
                  )}
                  {u.devAccount && (
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-black text-muted-foreground">
                      fake account
                    </span>
                  )}
                  <span className="ml-auto text-[11px] text-muted-foreground">{u.beats} beats</span>
                </div>
                {u.stripeAccountId && (
                  <p className="mt-1 font-mono text-[10px] text-muted-foreground">{u.stripeAccountId}</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!u.emailVerified && (
                    <DevButton
                      busy={busyId === u.id + 'verify-email'}
                      onClick={() => void act(u.id, 'verify-email')}
                      label="Verify email"
                    />
                  )}
                  {u.role === 'PRODUCER' && u.payoutsStatus !== 'ACTIVE' && (
                    <DevButton
                      busy={busyId === u.id + 'enable-payouts'}
                      onClick={() => void act(u.id, 'enable-payouts')}
                      label="Enable payouts"
                      primary
                    />
                  )}
                  {u.role === 'PRODUCER' && context?.stripeConfigured && (
                    <DevButton
                      busy={busyId === u.id + 'connect-stripe'}
                      onClick={() => void act(u.id, 'connect-stripe')}
                      label="Create real Stripe test account"
                    />
                  )}
                  {u.role === 'PRODUCER' && u.payoutsStatus !== 'NOT_STARTED' && (
                    <DevButton
                      busy={busyId === u.id + 'reset-payouts'}
                      onClick={() => void act(u.id, 'reset-payouts')}
                      label="Reset"
                    />
                  )}
                </div>
              </div>
            ))}
            {shown.length === 0 && <p className="text-xs text-muted-foreground">No accounts match.</p>}
          </div>
        </>
      )}
    </section>
  )
}

function DevButton({
  label,
  onClick,
  busy,
  primary = false,
}: {
  label: string
  onClick: () => void
  busy: boolean
  primary?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={
        primary
          ? 'flex items-center gap-1.5 rounded-full bg-brand px-3 py-1.5 text-[11px] font-black text-brand-foreground disabled:opacity-50'
          : 'flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[11px] font-black hover:bg-surface-2 disabled:opacity-50'
      }
    >
      {busy && <Loader2 size={12} className="animate-spin" />}
      {label}
    </button>
  )
}
