import type Stripe from 'stripe'
import type { PayoutsStatus, PayoutStatus } from '@prisma/client'
import { prisma } from './prisma.ts'
import { formatMoney } from './money.ts'

/**
 * Prompt 17: paying producers with Stripe Connect.
 *
 * Charge type: destination charges through Checkout. The artist pays the
 * platform; Stripe transfers the payment to the producer's connected account
 * (`transfer_data.destination`) and sends `application_fee_amount` back to
 * the platform.
 *
 * Connected accounts use the Accounts v2 API (stripe.v2.core.accounts) with
 * the marketplace setup Stripe documents for destination-charge platforms:
 * Express dashboard, `fees_collector` and `losses_collector` = application
 * (the Platform profile in the Stripe Dashboard must have the marketplace
 * business model + loss-liability settings enabled for this to be accepted),
 * and the `recipient` configuration with `stripe_balance.stripe_transfers`.
 * Onboarding is Stripe-hosted (Account Links v2), so identity and bank
 * details never reach PROD4ME.
 */

// ─── Platform fee ───────────────────────────────────────────────────────────

/**
 * Prompt 19: PROD4ME's share of each paid sale is 12% by default, editable in
 * the dev panel (lib/platform-settings.ts, 0–30%). The percent env var from
 * Prompt 17 is only the fallback when no database row exists.
 */
export const DEFAULT_PLATFORM_FEE_PERCENT = 12
export const MAX_PLATFORM_FEE_PERCENT = 50

/**
 * PLATFORM_FEE_PERCENT: fallback percent 0–50 (default 12). Only used when
 * the PlatformSetting row is missing — the dev panel setting wins.
 */
export function parsePlatformFeePercent(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return DEFAULT_PLATFORM_FEE_PERCENT
  const value = Number(raw.trim())
  if (!Number.isFinite(value) || value < 0 || value > MAX_PLATFORM_FEE_PERCENT) return null
  return value
}

/**
 * The platform fee for a payment, in basis points (Prompt 19: 1200 = 12%),
 * rounded to whole cents and never more than the amount.
 */
export function platformFeeCents(amountCents: number, bps: number): number {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return 0
  if (!Number.isFinite(bps) || bps <= 0) return 0
  const fee = Math.round((amountCents * bps) / 10000)
  return Math.min(Math.max(fee, 0), amountCents)
}

/** Fee and producer share for a paid amount (cents) at a rate in basis points. */
export function splitPayment(amountCents: number, bps: number) {
  const applicationFeeCents = platformFeeCents(amountCents, bps)
  return { applicationFeeCents, producerAmountCents: amountCents - applicationFeeCents }
}

// ─── Account status ─────────────────────────────────────────────────────────

/** The subset of a v2 Account the status mapping reads. */
export type AccountStatusInput = {
  configuration?: {
    recipient?: {
      capabilities?: {
        stripe_balance?: {
          stripe_transfers?: { status?: string; status_details?: Array<{ code?: string }> } | null
        } | null
      } | null
    } | null
  } | null
  requirements?: {
    entries?: Array<{ awaiting_action_from?: string; minimum_deadline?: { status?: string } | null }> | null
  } | null
} | null

/**
 * Maps a v2 Account to the app's payout status:
 *  - ACTIVE: the recipient `stripe_transfers` capability is active
 *  - ACTION_REQUIRED: the producer must provide information (onboarding not
 *    finished, past-due requirements, or the capability was rejected)
 *  - PENDING: everything is submitted and Stripe is reviewing it
 *  - NOT_STARTED: no account
 */
export function mapAccountToPayoutsStatus(account: AccountStatusInput): PayoutsStatus {
  if (!account) return 'NOT_STARTED'
  const transfers = account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers
  const status = transfers?.status
  if (status === 'active') return 'ACTIVE'
  if (status === 'rejected' || status === 'unsupported') return 'ACTION_REQUIRED'

  const entries = account.requirements?.entries ?? []
  const userMustAct = entries.some(
    entry =>
      entry.awaiting_action_from === 'user' &&
      (entry.minimum_deadline?.status === 'currently_due' || entry.minimum_deadline?.status === 'past_due')
  )
  if (userMustAct) return 'ACTION_REQUIRED'
  if ((transfers?.status_details ?? []).some(detail => detail.code === 'requirements_past_due')) {
    return 'ACTION_REQUIRED'
  }
  // nothing the producer can do right now: Stripe is verifying
  return 'PENDING'
}

/** True when the producer can receive destination-charge transfers. */
export function acceptsPayments(producer: { stripeAccountId: string | null; payoutsStatus: PayoutsStatus }): boolean {
  return Boolean(producer.stripeAccountId) && producer.payoutsStatus === 'ACTIVE'
}

export const NOT_ACCEPTING_PAYMENTS = "This producer isn't set up to receive payments yet."
export const SET_UP_PAYOUTS_FIRST = 'Set up payouts to sell paid beats. Free beats can be published now.'

// ─── Stripe calls ───────────────────────────────────────────────────────────

const ACCOUNT_INCLUDE = ['configuration.recipient', 'requirements'] as const

/** Retrieves the account from Stripe and stores the mapped status. */
export async function syncPayoutsStatus(stripe: Stripe, stripeAccountId: string): Promise<PayoutsStatus> {
  const account = await stripe.v2.core.accounts.retrieve(stripeAccountId, { include: [...ACCOUNT_INCLUDE] })
  const status = mapAccountToPayoutsStatus(account as AccountStatusInput)
  await prisma.user.updateMany({ where: { stripeAccountId }, data: { payoutsStatus: status } })
  return status
}

/**
 * Returns the producer's connected account ID, creating the Accounts v2
 * account on first use. Concurrent first calls can't create two accounts:
 * the create uses an idempotency key per user, and the ID is only saved
 * while the column is still empty.
 */
export async function ensureConnectedAccount(
  stripe: Stripe,
  user: { id: string; email: string; username: string; stripeAccountId: string | null }
): Promise<string> {
  if (user.stripeAccountId) return user.stripeAccountId

  const account = await stripe.v2.core.accounts.create(
    {
      contact_email: user.email,
      display_name: user.username,
      dashboard: 'express',
      identity: { country: 'us' },
      configuration: {
        recipient: {
          capabilities: { stripe_balance: { stripe_transfers: { requested: true } } },
        },
      },
      defaults: {
        currency: 'usd',
        // Destination-charge marketplace: the platform bears the losses and
        // collects the fees. Stripe only accepts losses_collector
        // 'application' when the Platform profile (Dashboard → Settings →
        // Connect → Platform profile) has the marketplace business model and
        // loss-liability settings configured — otherwise creation fails with
        // account_creation_losses_collector_unavailable.
        responsibilities: { fees_collector: 'application', losses_collector: 'application' },
      },
      include: [...ACCOUNT_INCLUDE],
      metadata: { userId: user.id },
    },
    { idempotencyKey: `connect-account-${user.id}` }
  )

  const saved = await prisma.user.updateMany({
    where: { id: user.id, stripeAccountId: null },
    data: { stripeAccountId: account.id, payoutsStatus: mapAccountToPayoutsStatus(account as AccountStatusInput) },
  })
  if (saved.count === 0) {
    // another request saved an account first: use that one
    const current = await prisma.user.findUnique({ where: { id: user.id }, select: { stripeAccountId: true } })
    if (current?.stripeAccountId) return current.stripeAccountId
  }
  return account.id
}

/** Account Links require HTTPS return/refresh URLs, even in test mode. */
export function assertHttpsAppUrl(appUrl: string): string | null {
  if (appUrl.startsWith('https://')) return null
  // Outside production, let http://localhost through and let STRIPE decide.
  // Refusing it here made payout setup impossible on a dev machine, which is
  // the one place it most needs exercising. If Stripe rejects the return URL,
  // the onboard route turns that into the tunnel advice instead (see
  // onboardingUrlHelp).
  if (process.env.NODE_ENV !== 'production' && isLocalAppUrl(appUrl)) return null
  return `Stripe onboarding needs an https:// app URL (APP_URL is ${appUrl}). Test it on Railway or through an HTTPS tunnel.`
}

/** http://localhost[:port] or http://127.0.0.1[:port], trailing slash ignored. */
export function isLocalAppUrl(appUrl: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(appUrl.replace(/\/+$/, ''))
}

/**
 * Stripe rejects some return URLs (notably non-HTTPS ones). Turn that into
 * advice rather than a bare "try again in a moment", which is what the
 * generic handler would say.
 */
export function onboardingUrlHelp(error: unknown, appUrl: string): string | null {
  const message = (error as { message?: string }).message ?? ''
  if (!/url/i.test(message)) return null
  return (
    `Stripe would not accept ${appUrl} as the return URL. ` +
    'Run an HTTPS tunnel (e.g. `stripe listen` is not enough — use ngrok or cloudflared) ' +
    'and set APP_URL to the https:// address, or finish payout setup on the deployed site.'
  )
}

/**
 * Single-use Stripe-hosted onboarding link (expires after a few minutes).
 *
 * Express connected accounts only accept `account_onboarding` Account Links.
 * Stripe rejects `account_update` for them ("Valid types for this account are
 * [\"account_onboarding\"]"), so both first-time setup and later updates use
 * `account_onboarding` with `eventually_due` fields.
 */
export async function createOnboardingLink(
  stripe: Stripe,
  stripeAccountId: string,
  appUrl: string
): Promise<string> {
  const urls = {
    refresh_url: `${appUrl}/api/payouts/onboard/refresh`,
    return_url: `${appUrl}/?view=dashboard&payouts=return`,
    collection_options: { fields: 'eventually_due' as const },
  }
  const link = await stripe.v2.core.accountLinks.create({
    account: stripeAccountId,
    use_case: { type: 'account_onboarding', account_onboarding: urls },
  })
  return link.url
}

/**
 * Link to the producer's Express dashboard (payouts, bank account, tax
 * info). Accounts v2 does this with an Account Link whose use case is
 * `account_dashboard`. The installed SDK (stripe 23, API 2026-09-30) doesn't
 * type that use case yet, so the params are passed through untyped; if
 * Stripe rejects it, the caller reports the dashboard as unavailable.
 */
export async function createDashboardLink(stripe: Stripe, stripeAccountId: string, appUrl: string): Promise<string> {
  const params = {
    account: stripeAccountId,
    use_case: {
      type: 'account_dashboard',
      account_dashboard: { refresh_url: `${appUrl}/api/payouts/dashboard-link` },
    },
  }
  const link = await stripe.v2.core.accountLinks.create(params as unknown as Stripe.V2.Core.AccountLinkCreateParams)
  return link.url
}

// ─── Earnings ───────────────────────────────────────────────────────────────

/** Producer earnings (after the platform fee) from paid, non-refunded sales. */
export async function producerEarnings(producerId: string, now = new Date()) {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const where = { producerId, status: 'SUCCEEDED' as const, refundedAt: null }
  const [allTime, thisMonth] = await Promise.all([
    prisma.payment.aggregate({ where, _sum: { producerAmountCents: true }, _count: { _all: true } }),
    prisma.payment.aggregate({
      where: { ...where, createdAt: { gte: monthStart } },
      _sum: { producerAmountCents: true },
      _count: { _all: true },
    }),
  ])
  return {
    allTimeCents: allTime._sum.producerAmountCents ?? 0,
    allTimeSales: allTime._count._all,
    thisMonthCents: thisMonth._sum.producerAmountCents ?? 0,
    thisMonthSales: thisMonth._count._all,
  }
}

// ─── Prompt 18: balance, schedule, bank account, cash-out ───────────────────
//
// PROD4ME never collects, sees, or stores bank account or card numbers.
// Producers add and change bank accounts only on Stripe-hosted pages; the app
// reads back only what Stripe returns (bank name, last 4 digits, currency,
// status). Stripe account objects are never logged in full.

/** Instant payouts are opt-in: set INSTANT_PAYOUTS_ENABLED=1 to show them. */
export function parseInstantPayoutsEnabled(raw: string | undefined): boolean {
  return raw?.trim() === '1'
}

export function instantPayoutsEnabled(): boolean {
  return parseInstantPayoutsEnabled(process.env.INSTANT_PAYOUTS_ENABLED)
}

/**
 * PAYOUT_DELAY_DAYS (optional, 0–31): holds money a few extra days before it
 * becomes available, so a refund can land before a payout leaves. Unset =
 * Stripe's default. Tradeoff: slower payouts vs. less refund risk — see
 * DEPLOY.md, Stripe Connect.
 */
export function parsePayoutDelayDays(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return null
  const value = Number(raw.trim())
  if (!Number.isInteger(value) || value < 0 || value > 31) return null
  return value
}

export function payoutDelayDays(): number | null {
  const value = parsePayoutDelayDays(process.env.PAYOUT_DELAY_DAYS)
  return value ?? null
}

/** The Payouts API `status` → the Payout row's status. */
export function stripePayoutStatus(status: string | null | undefined): PayoutStatus {
  switch (status) {
    case 'in_transit':
      return 'IN_TRANSIT'
    case 'paid':
      return 'PAID'
    case 'failed':
      return 'FAILED'
    case 'canceled':
      return 'CANCELED'
    default:
      return 'PENDING'
  }
}

/** "$12.34 failed: insufficient_funds — account_closed" style, short. */
export function payoutFailureMessage(payout: { failure_message?: string | null; failure_code?: string | null }): string | null {
  return payout.failure_message ?? payout.failure_code ?? null
}

// ─── Balance (cached 30s per producer) ──────────────────────────────────────

export type StripeBalance = {
  /** Funds that can be paid out now (can be negative after a refund). */
  availableCents: number
  /** Recent sales that still have to clear. */
  pendingCents: number
  /** Funds available for an instant payout, or null when Stripe returns none. */
  instantAvailableCents: number | null
}

const BALANCE_CACHE_MS = 30_000
const balanceCache = new Map<string, { at: number; balance: StripeBalance }>()

/** Drops the cached balance for one producer (schedule changes, payouts). */
export function invalidateBalanceCache(producerId: string): void {
  balanceCache.delete(producerId)
}

type UsdBalanceEntry = { amount?: number; currency?: string } | null | undefined

function usdCents(entries: UsdBalanceEntry[] | undefined): number | null {
  const usd = (entries ?? []).find(entry => entry?.currency === 'usd')
  return usd ? (usd.amount ?? 0) : null
}

/** GET /v1/balance on the connected account, USD amounts only. */
export async function retrieveStripeBalance(stripe: Stripe, stripeAccountId: string): Promise<StripeBalance> {
  const balance = await stripe.balance.retrieve({}, { stripeAccount: stripeAccountId })
  return {
    availableCents: usdCents(balance.available as UsdBalanceEntry[]) ?? 0,
    pendingCents: usdCents(balance.pending as UsdBalanceEntry[]) ?? 0,
    instantAvailableCents: usdCents(balance.instant_available as UsdBalanceEntry[] | undefined),
  }
}

/** Cached retrieveStripeBalance (30 seconds per producer). */
export async function retrieveStripeBalanceCached(
  stripe: Stripe,
  producerId: string,
  stripeAccountId: string
): Promise<StripeBalance> {
  const hit = balanceCache.get(producerId)
  if (hit && Date.now() - hit.at < BALANCE_CACHE_MS) return hit.balance
  const balance = await retrieveStripeBalance(stripe, stripeAccountId)
  balanceCache.set(producerId, { at: Date.now(), balance })
  return balance
}

// ─── Bank account summary ───────────────────────────────────────────────────

/** What the app shows about the producer's bank — Stripe's summary only. */
export type BankAccountSummary = {
  bankName: string | null
  last4: string | null
  /** Stripe's bank account status: new | validated | verified | errored. */
  status: string
  currency: string
  /** True when Stripe lists `instant` in the account's available payout methods. */
  instantEligible: boolean
}

interface ExternalBankAccount {
  bank_name?: string | null
  last4?: string | null
  status?: string | null
  currency?: string | null
  default_for_currency?: boolean | null
  available_payout_methods?: string[] | null
}

/**
 * The connected account's default (or first) USD bank account, from the
 * External Accounts API — which Stripe documents as the way to manage payout
 * accounts for both Accounts v1 and Accounts v2. Returns null when the
 * producer hasn't added a bank account yet.
 */
export async function retrieveBankAccount(stripe: Stripe, stripeAccountId: string): Promise<BankAccountSummary | null> {
  const list = await stripe.accounts.listExternalAccounts(
    stripeAccountId,
    { object: 'bank_account' },
    { stripeAccount: stripeAccountId }
  )
  const accounts = list.data as ExternalBankAccount[]
  if (accounts.length === 0) return null
  const bank = accounts.find(account => account.default_for_currency) ?? accounts[0]!
  return {
    bankName: bank.bank_name ?? null,
    last4: bank.last4 ?? null,
    status: bank.status ?? 'new',
    currency: bank.currency ?? 'usd',
    instantEligible: (bank.available_payout_methods ?? []).includes('instant'),
  }
}

// ─── Payout schedule (Balance Settings API) ─────────────────────────────────

export type ScheduleName = 'DAILY' | 'WEEKLY' | 'MANUAL'

/**
 * The Balance Settings API parameters for the app's schedule choice.
 * WEEKLY = every Monday. With PAYOUT_DELAY_DAYS set, automatic schedules also
 * get `delay_days_override` so refunds have time to land first.
 */
export function scheduleParams(
  schedule: ScheduleName,
  delayDays: number | null = payoutDelayDays()
): { interval: 'daily' | 'weekly' | 'manual'; weekly_payout_days?: Array<'monday'> } {
  const base =
    schedule === 'DAILY'
      ? { interval: 'daily' as const }
      : schedule === 'WEEKLY'
        ? { interval: 'weekly' as const, weekly_payout_days: ['monday'] as Array<'monday'> }
        : { interval: 'manual' as const }
  return base
}

/** Reads the connected account's schedule back as the app's name. */
export function mapBalanceSettingsSchedule(interval: string | null | undefined): ScheduleName {
  if (interval === 'manual') return 'MANUAL'
  if (interval === 'weekly') return 'WEEKLY'
  return 'DAILY'
}

/** GET /v1/balance_settings on the connected account. */
export async function retrievePayoutSchedule(stripe: Stripe, stripeAccountId: string): Promise<ScheduleName> {
  const settings = await stripe.balanceSettings.retrieve({}, { stripeAccount: stripeAccountId })
  const schedule = (settings as { payments?: { payouts?: { schedule?: { interval?: string | null } | null } | null } | null })
    .payments?.payouts?.schedule
  return mapBalanceSettingsSchedule(schedule?.interval)
}

/**
 * PATCH /v1/balance_settings on the connected account, then mirrored to
 * User.payoutSchedule by the caller. `delayDaysOverride` holds funds a few
 * extra days on automatic schedules (PAYOUT_DELAY_DAYS); Stripe ignores it
 * for the manual interval.
 */
export async function setPayoutSchedule(
  stripe: Stripe,
  stripeAccountId: string,
  schedule: ScheduleName,
  delayDays: number | null = payoutDelayDays()
): Promise<void> {
  const params: Record<string, unknown> = {
    payments: {
      payouts: { schedule: scheduleParams(schedule, delayDays) },
    },
  }
  if (delayDays !== null && schedule !== 'MANUAL') {
    ;(params.payments as Record<string, unknown>).settlement_timing = { delay_days_override: delayDays }
  }
  await stripe.balanceSettings.update(params as never, { stripeAccount: stripeAccountId })
}

// ─── Cash-out (Payouts API) ─────────────────────────────────────────────────

/** Minimum cash-out: $1.00 (Prompt 18). */
export const MIN_CASHOUT_CENTS = 100

/**
 * Creates a payout on the connected account (acting as the connected account
 * with the Stripe-Account header). Only valid while the account is on the
 * MANUAL schedule — Stripe refuses payouts on automatic ones. Callers pass
 * the idempotency key so a retried request can never pay out twice.
 */
export async function createProducerPayout(
  stripe: Stripe,
  stripeAccountId: string,
  amountCents: number,
  options: { method?: 'STANDARD' | 'INSTANT'; idempotencyKey: string }
) {
  return stripe.payouts.create(
    {
      amount: amountCents,
      currency: 'usd',
      method: options.method === 'INSTANT' ? 'instant' : 'standard',
    },
    { stripeAccount: stripeAccountId, idempotencyKey: options.idempotencyKey }
  )
}

/** Saves one Payout row per Stripe payout (idempotent on stripePayoutId). */
export async function savePayout(
  producerId: string,
  payout: {
    id: string
    amount?: number | null
    currency?: string | null
    method?: string | null
    status?: string | null
    arrival_date?: number | null
    failure_message?: string | null
    failure_code?: string | null
  },
  bankLast4: string | null
) {
  const data = {
    amountCents: payout.amount ?? 0,
    currency: payout.currency ?? 'usd',
    method: payout.method === 'instant' ? ('INSTANT' as const) : ('STANDARD' as const),
    status: stripePayoutStatus(payout.status),
    arrivalDate: payout.arrival_date ? new Date(payout.arrival_date * 1000) : null,
    failureMessage: payoutFailureMessage(payout),
    bankLast4,
  }
  return prisma.payout.upsert({
    where: { stripePayoutId: payout.id },
    create: { producerId, stripePayoutId: payout.id, ...data },
    update: data,
  })
}

// ─── Bank account link (Stripe-hosted) ──────────────────────────────────────

/**
 * Single-use Stripe-hosted link for adding or changing the bank account
 * (Account Link, `account_onboarding` use case with `eventually_due` fields).
 * Bank details are collected and stored by Stripe alone; the app only sees
 * the summary afterwards.
 *
 * Express accounts cannot use the `account_update` use case, so updates reuse
 * `account_onboarding`: Stripe only asks for fields that are missing or need
 * attention on this account.
 */
export async function createBankUpdateLink(stripe: Stripe, stripeAccountId: string, appUrl: string): Promise<string> {
  const link = await stripe.v2.core.accountLinks.create({
    account: stripeAccountId,
    use_case: {
      type: 'account_onboarding',
      account_onboarding: {
        refresh_url: `${appUrl}/api/payouts/onboard/refresh`,
        return_url: `${appUrl}/?view=dashboard&payouts=bank`,
        collection_options: { fields: 'eventually_due' },
      },
    },
  })
  return link.url
}

// ─── Notification text (shared by webhooks and derived notifications) ───────

export function payoutFailedText(amountCents: number, reason: string | null): string {
  return `Your payout of ${formatMoney(amountCents)} failed${reason ? `: ${reason}` : ''}. Update your bank account.`
}

export function payoutPaidText(amountCents: number, last4: string | null): string {
  return `${formatMoney(amountCents)} is on its way to your bank${last4 ? ` ending in ${last4}` : ''}.`
}
