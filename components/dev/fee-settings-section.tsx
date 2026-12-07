'use client'

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Percent } from 'lucide-react'

/**
 * Prompt 19: Platform fee settings (dev panel, admin only). Shows the live
 * fee, the minimum paid price, and the last change; editing requires a
 * confirmation and goes through PATCH /api/dev/settings, which re-checks
 * admin access and the ranges server-side.
 */

type FeeSettings = {
  feeBps: number
  minPaidPriceCents: number
  updatedAt: string | null
  updatedBy: string | null
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`
const percent = (bps: number) => `${(bps / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`

/** "A $30 sale: artist pays $30.00, producer earns $26.40, PROD4ME keeps
 *  $3.60 before Stripe fees ($1.17)." — Stripe estimate: 2.9% + 30¢. */
function saleExample(amountCents: number, feeBps: number) {
  const feeCents = Math.round((amountCents * feeBps) / 10000)
  const producerCents = amountCents - feeCents
  const stripeCents = Math.round(amountCents * 0.029) + 30
  return { feeCents, producerCents, stripeCents }
}

export function FeeSettingsSection() {
  const [settings, setSettings] = useState<FeeSettings | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // staged edits (percent + minimum in dollars); saved only after Confirm
  const [feePercentInput, setFeePercentInput] = useState('')
  const [minPriceInput, setMinPriceInput] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [dirty, setDirty] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/dev/settings', { cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not load settings')
      setSettings(data as FeeSettings)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load settings')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // keep the inputs in sync with the loaded settings until the admin edits
  useEffect(() => {
    if (!settings || dirty) return
    setFeePercentInput((settings.feeBps / 100).toString())
    setMinPriceInput((settings.minPaidPriceCents / 100).toFixed(2))
  }, [settings, dirty])

  const currentFeePercent = Number(feePercentInput)
  const currentMinPrice = Number(minPriceInput)
  const liveFeeBps = Number.isFinite(currentFeePercent) ? Math.round(currentFeePercent * 100) : null
  const liveMinCents = Number.isFinite(currentMinPrice) ? Math.round(currentMinPrice * 100) : null
  const feeValid = liveFeeBps !== null && liveFeeBps >= 0 && liveFeeBps <= 3000
  const minValid = liveMinCents !== null && liveMinCents >= 50 && liveMinCents <= 60000
  const example = saleExample(3000, feeValid ? liveFeeBps! : settings?.feeBps ?? 1200)

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const body: Record<string, number> = {}
      if (settings && Math.round(currentFeePercent * 100) !== settings.feeBps) body.feeBps = Math.round(currentFeePercent * 100)
      if (settings && Math.round(currentMinPrice * 100) !== settings.minPaidPriceCents) {
        body.minPaidPriceCents = Math.round(currentMinPrice * 100)
      }
      const res = await fetch('/api/dev/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save settings')
      setSettings(data as FeeSettings)
      setConfirmOpen(false)
      setDirty(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings')
    } finally {
      setBusy(false)
    }
  }

  const changed =
    settings !== null &&
    ((Number.isFinite(currentFeePercent) && Math.round(currentFeePercent * 100) !== settings.feeBps) ||
      (Number.isFinite(currentMinPrice) && Math.round(currentMinPrice * 100) !== settings.minPaidPriceCents))

  return (
    <section className="mt-8 rounded-2xl border border-border bg-surface p-6">
      <div className="flex items-center gap-2">
        <Percent size={16} className="text-brand" />
        <h2 className="text-sm font-bold uppercase tracking-widest text-brand">Platform fee</h2>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Applied to every NEW checkout (through Stripe&apos;s application fee). Past payments keep the rate they
        were sold at. Producers see the live rate in their earnings previews.
      </p>

      {!settings && !error && (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 size={14} className="animate-spin" /> Loading settings…
        </p>
      )}
      {error && <p className="mt-3 text-xs font-bold text-error">{error}</p>}

      {settings && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-background p-3">
              <p className="text-xs font-bold text-muted-foreground">Current fee</p>
              <p className="mt-1 text-xl font-black tabular-nums">{percent(settings.feeBps)}</p>
              <p className="text-[11px] text-muted-foreground">{settings.feeBps} bps of each paid sale</p>
            </div>
            <div className="rounded-2xl border border-border bg-background p-3">
              <p className="text-xs font-bold text-muted-foreground">Minimum paid price</p>
              <p className="mt-1 text-xl font-black tabular-nums">{money(settings.minPaidPriceCents)}</p>
              <p className="text-[11px] text-muted-foreground">free ($0) beats stay allowed</p>
            </div>
            <div className="col-span-2 rounded-2xl border border-border bg-background p-3 sm:col-span-1">
              <p className="text-xs font-bold text-muted-foreground">Last change</p>
              {settings.updatedAt ? (
                <>
                  <p className="mt-1 text-sm font-black">{settings.updatedBy ?? 'unknown'}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(settings.updatedAt).toLocaleString()}
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 text-sm font-black text-muted-foreground">never</p>
                  <p className="text-[11px] text-muted-foreground">using the default / env value</p>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-muted-foreground">
              Fee % (0–30)
              <input
                value={feePercentInput}
                onChange={e => {
                  setDirty(true)
                  setFeePercentInput(e.target.value.replace(/[^0-9.]/g, ''))
                }}
                className="input mt-1.5"
                inputMode="decimal"
                disabled={busy}
              />
            </label>
            <label className="text-xs font-bold text-muted-foreground">
              Minimum paid price, $ (0.50–600)
              <input
                value={minPriceInput}
                onChange={e => {
                  setDirty(true)
                  setMinPriceInput(e.target.value.replace(/[^0-9.]/g, ''))
                }}
                className="input mt-1.5"
                inputMode="decimal"
                disabled={busy}
              />
            </label>
          </div>
          {(!feeValid || !minValid) && (
            <p className="mt-2 text-xs font-bold text-error">
              {!feeValid ? 'Fee must be a number between 0 and 30.' : ''}
              {!feeValid && !minValid ? ' ' : ''}
              {!minValid ? 'Minimum paid price must be between $0.50 and $600.' : ''}
            </p>
          )}

          {/* live example */}
          <p className="mt-3 rounded-2xl border border-border bg-background p-3 text-xs text-muted-foreground">
            <span className="font-bold text-foreground">Example — a $30 sale:</span> the artist pays $30.00, the
            producer earns {money(example.producerCents)}, and PROD4ME keeps {money(example.feeCents)} before
            Stripe fees ({money(example.stripeCents)}, estimate — 2.9% + $0.30).
          </p>

          {confirmOpen ? (
            <div className="mt-4 rounded-2xl border border-warning/40 bg-warning/[.06] p-3">
              <p className="text-xs font-bold">
                Change the fee to {feeValid ? percent(liveFeeBps!) : '—'} and the minimum paid price to{' '}
                {minValid ? money(liveMinCents!) : '—'}? New checkouts only — past sales keep their original rate.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={busy || !feeValid || !minValid}
                  className="rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground disabled:opacity-50"
                >
                  {busy && <Loader2 size={13} className="mr-1 inline animate-spin" />} Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  disabled={busy}
                  className="rounded-full border border-border px-4 py-2 text-xs font-black disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={busy || !changed || !feeValid || !minValid}
              className="mt-4 rounded-full bg-brand px-4 py-2 text-xs font-black text-brand-foreground disabled:opacity-50"
            >
              Save changes
            </button>
          )}
        </>
      )}
    </section>
  )
}
