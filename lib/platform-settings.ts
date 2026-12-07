/**
 * Prompt 19: editable platform settings, stored in the PlatformSetting table
 * so the admin can change them from the dev panel without a redeploy.
 *
 * Keys: `platform_fee_bps` (basis points, 1200 = 12%) and
 * `min_paid_price_cents` (500 = $5).
 *
 * Reads are cached for 60 seconds per server instance. Missing (or corrupt)
 * rows fall back to the Prompt 17 environment variable — PLATFORM_FEE_PERCENT,
 * a whole-number percent whose default is 12 — and $5. The allowed fee range
 * is 0–3000 bps (0–30%); the allowed minimum paid price is $0.50–$600.
 */

import { prisma } from './prisma.ts'
import { parsePlatformFeePercent } from './payouts.ts'
import { formatMoney } from './money.ts'

export const FEE_BPS_KEY = 'platform_fee_bps'
export const MIN_PAID_PRICE_KEY = 'min_paid_price_cents'

export const MIN_FEE_BPS = 0
export const MAX_FEE_BPS = 3000
/** PLATFORM_FEE_PERCENT's default (12%) as basis points. */
export const DEFAULT_FEE_BPS = parsePlatformFeePercent(undefined)! * 100

export const MIN_MIN_PAID_PRICE_CENTS = 50 // Stripe's own minimum
export const MAX_MIN_PAID_PRICE_CENTS = 600 * 100 // MAX_PRICE_DOLLARS
export const DEFAULT_MIN_PAID_PRICE_CENTS = 500

export type PlatformSettings = {
  feeBps: number
  minPaidPriceCents: number
}

/** Whole basis points 0–3000, or null. */
export function parseFeeBps(raw: unknown): number | null {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null
  const value = typeof raw === 'number' ? raw : Number(raw.trim())
  if (!Number.isInteger(value) || value < MIN_FEE_BPS || value > MAX_FEE_BPS) return null
  return value
}

/** Whole cents $0.50–$600, or null. */
export function parseMinPaidPriceCents(raw: unknown): number | null {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null
  const value = typeof raw === 'number' ? raw : Number(raw.trim())
  if (!Number.isInteger(value) || value < MIN_MIN_PAID_PRICE_CENTS || value > MAX_MIN_PAID_PRICE_CENTS) {
    return null
  }
  return value
}

// ─── 60-second cache ────────────────────────────────────────────────────────

const CACHE_MS = 60_000
let cache: { at: number; settings: PlatformSettings } | null = null

/** Drops the cache (the admin PATCH and tests call this). */
export function invalidateSettingsCache(): void {
  cache = null
}

function feeBpsFromEnv(): number {
  const percent = parsePlatformFeePercent(process.env.PLATFORM_FEE_PERCENT) ?? parsePlatformFeePercent(undefined)!
  return Math.round(percent * 100)
}

/** Reads both settings from the database, falling back per row. If the
 *  database is unreachable — e.g. `next build` prerendering /terms on
 *  Railway, where the build has no DATABASE_URL — the env fallbacks are
 *  served instead of throwing, so pages and sales never block. */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.settings

  const settings: PlatformSettings = {
    // no fee row → the Prompt 17 env var (default 12%) is the fallback
    feeBps: feeBpsFromEnv(),
    minPaidPriceCents: DEFAULT_MIN_PAID_PRICE_CENTS,
  }

  let rows: Array<{ key: string; value: string }>
  try {
    rows = await prisma.platformSetting.findMany({
      where: { key: { in: [FEE_BPS_KEY, MIN_PAID_PRICE_KEY] } },
    })
  } catch (error) {
    // Same fail-open spirit as the per-row fallbacks below: a database
    // outage must never break rendering or sales. Not cached — the next
    // call retries the database.
    console.error('platform settings: database unreachable, using env fallbacks:', error)
    return settings
  }

  for (const row of rows) {
    if (row.key === FEE_BPS_KEY) {
      // corrupt value → keep the env fallback, never block sales
      settings.feeBps = parseFeeBps(row.value) ?? feeBpsFromEnv()
    } else if (row.key === MIN_PAID_PRICE_KEY) {
      settings.minPaidPriceCents = parseMinPaidPriceCents(row.value) ?? DEFAULT_MIN_PAID_PRICE_CENTS
    }
  }
  cache = { at: Date.now(), settings }
  return settings
}

export async function getFeeBps(): Promise<number> {
  return (await getPlatformSettings()).feeBps
}

export async function getMinPaidPriceCents(): Promise<number> {
  return (await getPlatformSettings()).minPaidPriceCents
}

/**
 * The rejection message for a paid price below the minimum ("$0.01–$4.99").
 * Free ($0) beats never get here — $0 stays allowed.
 */
export function paidPriceTooLowError(minPaidPriceCents: number): string {
  return `Paid beats start at ${formatMoney(minPaidPriceCents)}.`
}

/** True when the paid amount (non-exclusive price, exclusive price, offer) meets the minimum. */
export function meetsMinPaidPrice(amountCents: number, minPaidPriceCents: number): boolean {
  return amountCents >= minPaidPriceCents
}

/** The message for an offer/counter below the minimum. */
export function offerTooLowError(minPaidPriceCents: number): string {
  return `Offers must be at least ${formatMoney(minPaidPriceCents)}.`
}

/** The message for a counter below the minimum. */
export function counterTooLowError(minPaidPriceCents: number): string {
  return `Counters must be at least ${formatMoney(minPaidPriceCents)}.`
}

// ─── Admin writes ───────────────────────────────────────────────────────────

export type SaveSettingsResult = {
  feeBps: number
  minPaidPriceCents: number
  updatedAt: Date
  updatedBy: string | null
  /** Which keys existed before this change (false = still on fallback). */
  feeBpsIsExplicit: boolean
  minPaidPriceIsExplicit: boolean
}

/**
 * Upserts one or both settings (admin PATCH /api/dev/settings). Reads the
 * current rows first so an unchanged value is never written as "changed".
 */
export async function savePlatformSettings(
  input: { feeBps?: number; minPaidPriceCents?: number },
  updatedBy: string | null
): Promise<SaveSettingsResult> {
  const existing = await prisma.platformSetting.findMany({
    where: { key: { in: [FEE_BPS_KEY, MIN_PAID_PRICE_KEY] } },
  })
  const existingByKey = new Map(existing.map(row => [row.key, row]))

  const now = new Date()
  if (input.feeBps !== undefined) {
    await prisma.platformSetting.upsert({
      where: { key: FEE_BPS_KEY },
      create: { key: FEE_BPS_KEY, value: String(input.feeBps), updatedBy, updatedAt: now },
      update: { value: String(input.feeBps), updatedBy, updatedAt: now },
    })
  }
  if (input.minPaidPriceCents !== undefined) {
    await prisma.platformSetting.upsert({
      where: { key: MIN_PAID_PRICE_KEY },
      create: { key: MIN_PAID_PRICE_KEY, value: String(input.minPaidPriceCents), updatedBy, updatedAt: now },
      update: { value: String(input.minPaidPriceCents), updatedBy, updatedAt: now },
    })
  }

  invalidateSettingsCache()
  const settings = await getPlatformSettings()
  const latest = await prisma.platformSetting.findMany({
    where: { key: { in: [FEE_BPS_KEY, MIN_PAID_PRICE_KEY] } },
    orderBy: { updatedAt: 'desc' },
  })
  const lastChanged = latest[0] ?? null

  return {
    feeBps: settings.feeBps,
    minPaidPriceCents: settings.minPaidPriceCents,
    updatedAt: lastChanged?.updatedAt ?? now,
    updatedBy: lastChanged?.updatedBy ?? updatedBy,
    feeBpsIsExplicit: input.feeBps !== undefined || existingByKey.has(FEE_BPS_KEY),
    minPaidPriceIsExplicit: input.minPaidPriceCents !== undefined || existingByKey.has(MIN_PAID_PRICE_KEY),
  }
}

/** The current values plus who changed them last (dev panel display). */
export async function getPlatformSettingsWithMeta(): Promise<
  PlatformSettings & { updatedAt: string | null; updatedBy: string | null }
> {
  const settings = await getPlatformSettings()
  const rows = await prisma.platformSetting.findMany({
    where: { key: { in: [FEE_BPS_KEY, MIN_PAID_PRICE_KEY] } },
    orderBy: { updatedAt: 'desc' },
  })
  const lastChanged = rows[0] ?? null
  return {
    ...settings,
    updatedAt: lastChanged?.updatedAt.toISOString() ?? null,
    updatedBy: lastChanged?.updatedBy ?? null,
  }
}
