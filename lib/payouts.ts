import type Stripe from 'stripe'
import type { PayoutsStatus } from '@prisma/client'
import { prisma } from './prisma.ts'

/**
 * Prompt 17: paying producers with Stripe Connect.
 *
 * Charge type: destination charges through Checkout. The artist pays the
 * platform; Stripe transfers the payment to the producer's connected account
 * (`transfer_data.destination`) and sends `application_fee_amount` back to
 * the platform.
 *
 * Connected accounts use the Accounts v2 API (stripe.v2.core.accounts) with
 * the marketplace setup Stripe documents for recipient-only accounts:
 * Express dashboard, `fees_collector` and `losses_collector` = application,
 * and the `recipient` configuration with `stripe_balance.stripe_transfers`.
 * Onboarding is Stripe-hosted (Account Links v2), so identity and bank
 * details never reach PROD4ME.
 */

// ─── Platform fee ───────────────────────────────────────────────────────────

export const DEFAULT_PLATFORM_FEE_PERCENT = 10
export const MAX_PLATFORM_FEE_PERCENT = 50

/**
 * PLATFORM_FEE_PERCENT: PROD4ME's share of each paid sale, 0–50 (default 10).
 *
 * With destination charges, Stripe's processing fee (about 2.9% + 30¢ per US
 * card payment) is taken from the PLATFORM's balance, not the producer's.
 * The platform fee has to cover it: a fee that's too low (or 0%) means
 * PROD4ME loses money on every sale. For example, at 3% a $10 sale earns
 * 30¢ while Stripe charges about 59¢.
 */
export function parsePlatformFeePercent(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === '') return DEFAULT_PLATFORM_FEE_PERCENT
  const value = Number(raw.trim())
  if (!Number.isFinite(value) || value < 0 || value > MAX_PLATFORM_FEE_PERCENT) return null
  return value
}

export function platformFeePercent(): number {
  const value = parsePlatformFeePercent(process.env.PLATFORM_FEE_PERCENT)
  // lib/env.ts refuses to start with an invalid value; fall back defensively
  return value ?? DEFAULT_PLATFORM_FEE_PERCENT
}

/** The platform fee for a payment, rounded to whole cents (never more than the amount). */
export function platformFeeCents(amountCents: number, percent = platformFeePercent()): number {
  if (!Number.isFinite(amountCents) || amountCents <= 0) return 0
  const fee = Math.round((amountCents * percent) / 100)
  return Math.min(Math.max(fee, 0), amountCents)
}

/** Fee and producer share for a paid amount (cents). */
export function splitPayment(amountCents: number, percent = platformFeePercent()) {
  const applicationFeeCents = platformFeeCents(amountCents, percent)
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
  return appUrl.startsWith('https://')
    ? null
    : `Stripe onboarding needs an https:// app URL (APP_URL is ${appUrl}). Test it on Railway or through an HTTPS tunnel.`
}

/** Single-use Stripe-hosted onboarding link (expires after a few minutes). */
export async function createOnboardingLink(
  stripe: Stripe,
  stripeAccountId: string,
  appUrl: string,
  update = false
): Promise<string> {
  const urls = {
    refresh_url: `${appUrl}/api/payouts/onboard/refresh`,
    return_url: `${appUrl}/?view=dashboard&payouts=return`,
    collection_options: { fields: 'eventually_due' as const },
  }
  const link = await stripe.v2.core.accountLinks.create({
    account: stripeAccountId,
    use_case: update
      ? { type: 'account_update', account_update: urls }
      : { type: 'account_onboarding', account_onboarding: urls },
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
