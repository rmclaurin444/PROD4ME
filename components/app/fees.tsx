'use client'

import { useEffect, useState } from 'react'

/**
 * Prompt 19: the live platform fee and minimum paid price on producer
 * screens. Sourced from GET /api/fees (60s server-side cache, no Stripe
 * calls) and cached 60s per tab. Until it loads — or if it fails — the UI
 * falls back to the defaults (12%, $5) so previews never block typing; the
 * server re-validates anyway.
 */

export type ProducerFees = {
  feePercent: number
  minPaidPriceCents: number
}

const FALLBACK_FEES: ProducerFees = { feePercent: 12, minPaidPriceCents: 500 }
const CACHE_MS = 60_000

let cached: { at: number; fees: ProducerFees } | null = null
let pending: Promise<ProducerFees> | null = null

async function loadFees(): Promise<ProducerFees> {
  const res = await fetch('/api/fees', { cache: 'no-store' })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Could not load fees')
  return { feePercent: data.feePercent, minPaidPriceCents: data.minPaidPriceCents }
}

/** Live fee + minimum paid price. Returns the fallback until first load. */
export function useProducerFees(): ProducerFees {
  const [fees, setFees] = useState<ProducerFees>(cached?.fees ?? FALLBACK_FEES)

  useEffect(() => {
    if (cached && Date.now() - cached.at < CACHE_MS) {
      setFees(cached.fees)
      return
    }
    if (!pending) {
      pending = loadFees()
        .then(fees => {
          cached = { at: Date.now(), fees }
          return fees
        })
        .catch(() => FALLBACK_FEES)
        .finally(() => {
          // let a later mount refetch after the cache window
          setTimeout(() => {
            pending = null
          }, CACHE_MS)
        })
    }
    void pending.then(setFees)
  }, [])

  return fees
}

/** The producer's earnings for an amount (cents) at the given fee percent. */
export function earningsCents(amountCents: number, feePercent: number): number {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return 0
  const fee = Math.round((amountCents * feePercent) / 100)
  return Math.max(amountCents - fee, 0)
}

const formatAmount = (cents: number) => `$${(cents / 100).toFixed(2)}`

/**
 * "You'll earn $26.40 after the 12% PROD4ME fee" — shown next to every
 * producer price field, updating as they type.
 */
export function EarningsPreview({
  amountCents,
  feePercent,
  freeLabel,
}: {
  amountCents: number
  feePercent: number
  /** Shown instead when the price is $0 (free beats carry no fee). */
  freeLabel?: string
}) {
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return <>{freeLabel ?? 'Free beats carry no PROD4ME fee.'}</>
  }
  return (
    <>
      You&apos;ll earn {formatAmount(earningsCents(amountCents, feePercent))} after the{' '}
      {feePercent.toLocaleString(undefined, { maximumFractionDigits: 2 })}% PROD4ME fee.
    </>
  )
}

/** "Paid beats start at $5." — matches the server message (lib/platform-settings.ts). */
export function priceTooLowMessage(minPaidPriceCents: number): string {
  return `Paid beats start at ${formatAmount(minPaidPriceCents)}.`
}
