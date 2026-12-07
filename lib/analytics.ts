import { prisma } from './prisma.ts'
import { expireStaleOffers } from './offers.ts'
import { Prisma } from '@prisma/client'

/**
 * Aggregations behind GET /api/dev/analytics (admin-only). Everything is a
 * read-only count/sum — no writes, no schema changes.
 *
 * `includeDev` toggles the `dev-*` seeded-account namespace (dev seeder
 * naming convention); by default those accounts are excluded so demo data
 * never hides real numbers.
 */

export type AnalyticsRange = '7d' | '30d' | 'all'

export type DailyPoint = { date: string; count: number }

export type AnalyticsResult = {
  range: AnalyticsRange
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
    /** gross sales (SUCCEEDED only — refunds are excluded) */
    revenueCents: number
    /** Prompt 17: the split of revenueCents. Payments from before Stripe
     *  Connect have no split, so these two can sum to less than revenueCents. */
    producerEarningsCents: number
    platformFeesCents: number
    /**
     * Prompt 19: platform fees minus ESTIMATED Stripe card fees
     * (2.9% + $0.30 per purchase, taken from the platform's share).
     * Connect account fees and payout fees are billed separately by Stripe.
     */
    netPlatformRevenueCents: number
    refunds: number
  }
  /** Prompt 17: producers by Stripe payout status */
  payoutsStatusCounts: Record<'NOT_STARTED' | 'PENDING' | 'ACTIVE' | 'ACTION_REQUIRED', number>
  /** Prompt 18: payout money moved (from the Payout ledger rows) */
  payouts: {
    /** payouts that reached the bank: count + total sent */
    sentCount: number
    sentCents: number
    failedCount: number
    /**
     * Producers whose estimated balance is negative: their share of paid
     * sales is less than what already left as payouts (refunds after a
     * cash-out). Stripe's balance is the source of truth; this is the
     * ledger-based estimate.
     */
    negativeProducers: number
  }
  /** Prompt 17: newest paid/refunded payments in range (admin Refund button) */
  recentPayments: Array<{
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
  }>
  feedRefreshes: number
  series: { signups: DailyPoint[]; streams: DailyPoint[]; purchases: DailyPoint[] }
  topBeats: Array<{ id: string; title: string; producer: string; streams: number }>
  topProducers: Array<{ id: string; name: string; streams: number }>
}

const DAY_MS = 24 * 60 * 60 * 1000

export function parseRange(value: string | null): AnalyticsRange {
  return value === '7d' || value === '30d' || value === 'all' ? value : '7d'
}

export function rangeStart(range: AnalyticsRange): Date | null {
  if (range === '7d') return new Date(Date.now() - 7 * DAY_MS)
  if (range === '30d') return new Date(Date.now() - 30 * DAY_MS)
  return null
}

/** User filter honoring the dev-* exclusion. */
function userFilter(includeDev: boolean) {
  return includeDev ? {} : { email: { not: { startsWith: 'dev-' } } }
}

export async function getAnalytics(
  range: AnalyticsRange,
  includeDev: boolean
): Promise<AnalyticsResult> {
  const start = rangeStart(range)
  const userWhere = userFilter(includeDev)

  // lazy expiry so overdue offers don't count as accepted (AWAITING_PAYMENT)
  await expireStaleOffers()

  const since = (col: 'createdAt') => (start ? { [col]: { gte: start } } : {})

  const [totalUsers, producers, artists, newUsers, activeUsers, totalBeats, newBeats] =
    await Promise.all([
      prisma.user.count({ where: userWhere }),
      prisma.user.count({ where: { ...userWhere, role: 'PRODUCER' } }),
      prisma.user.count({ where: { ...userWhere, role: 'ARTIST' } }),
      prisma.user.count({ where: { ...userWhere, ...since('createdAt') } }),
      // "active" = engaged (no login tracking exists in the app)
      prisma.engagementEvent.groupBy({
        by: ['userId'],
        where: { user: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
        _count: { _all: true },
      }),
      prisma.beat.count({ where: { producer: userWhere } }),
      prisma.beat.count({
        where: { producer: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
      }),
    ])

  const engagementRows = await prisma.engagementEvent.groupBy({
    by: ['type'],
    where: { user: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    _count: { _all: true },
  })
  const countOf = (type: string) =>
    engagementRows.find(row => row.type === type)?._count._all ?? 0
  const engagement = {
    streams: countOf('STREAM'),
    completions: countOf('PLAY_COMPLETE'),
    likes: countOf('LIKE'),
    comments: countOf('COMMENT'),
    saves: countOf('SAVE'),
    shares: countOf('SHARE'),
  }

  const [offersMade, offersAccepted, purchases, freeClaims, revenueAgg, feedRefreshes] = await Promise.all([
    prisma.offer.count({ where: { artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) } }),
    // acceptance = offers that reached AWAITING_PAYMENT or PAID
    prisma.offer.count({
      where: {
        artist: userWhere,
        status: { in: ['AWAITING_PAYMENT', 'PAID'] },
        ...(start ? { createdAt: { gte: start } } : {}),
      },
    }),
    prisma.payment.count({
      where: { status: 'SUCCEEDED', artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    }),
    prisma.license.count({
      where: { paymentId: null, artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    }),
    prisma.payment.aggregate({
      where: { status: 'SUCCEEDED', artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
      _sum: { amountCents: true, producerAmountCents: true, applicationFeeCents: true },
    }),
    // lightweight Prompt 12 counter (one FeedRefresh row per refresh)
    prisma.feedRefresh.count({
      where: { user: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    }),
  ])

  const commerce = {
    offersMade,
    offerAcceptanceRate: offersMade > 0 ? offersAccepted / offersMade : null,
    purchases,
    freeClaims,
    revenueCents: revenueAgg._sum.amountCents ?? 0,
    producerEarningsCents: revenueAgg._sum.producerAmountCents ?? 0,
    platformFeesCents: revenueAgg._sum.applicationFeeCents ?? 0,
    // Stripe card fees land on the platform's balance (destination charges),
    // so net revenue is fees minus the 2.9% + 30¢ estimate
    netPlatformRevenueCents:
      (revenueAgg._sum.applicationFeeCents ?? 0) -
      (Math.round((revenueAgg._sum.amountCents ?? 0) * 0.029) + purchases * 30),
    refunds: await prisma.payment.count({
      where: { status: 'REFUNDED', artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    }),
  }

  // ---- Prompt 17: payouts + recent payments ----
  const payoutsGroups = await prisma.user.groupBy({
    by: ['payoutsStatus'],
    where: { role: 'PRODUCER', ...userWhere },
    _count: { _all: true },
  })
  const payoutsStatusCounts = { NOT_STARTED: 0, PENDING: 0, ACTIVE: 0, ACTION_REQUIRED: 0 }
  for (const group of payoutsGroups) payoutsStatusCounts[group.payoutsStatus] = group._count._all

  // ---- Prompt 18: payout ledger totals + negative balances ----
  const payoutWhere = {
    producer: userWhere,
    ...(start ? { createdAt: { gte: start } } : {}),
  }
  const [sentAgg, failedCount, negativeRows] = await Promise.all([
    prisma.payout.aggregate({
      where: { ...payoutWhere, status: 'PAID' },
      _sum: { amountCents: true },
      _count: { _all: true },
    }),
    prisma.payout.count({ where: { ...payoutWhere, status: 'FAILED' } }),
    // estimated balance = paid, non-refunded producer share − payouts already
    // sent; negative means a refund pulled money back out after a cash-out
    prisma.$queryRaw<Array<{ count: bigint | number }>>`
      SELECT COUNT(*) AS count FROM "User" u
      WHERE u."stripeAccountId" IS NOT NULL
        ${includeDev ? Prisma.empty : Prisma.sql`AND u.email NOT LIKE 'dev-%'`}
        AND COALESCE((SELECT SUM(p."producerAmountCents") FROM "Payment" p
              WHERE p."producerId" = u.id AND p.status = 'SUCCEEDED' AND p."refundedAt" IS NULL), 0)
          - COALESCE((SELECT SUM(po."amountCents") FROM "Payout" po
              WHERE po."producerId" = u.id AND po.status = 'PAID'), 0) < 0
    `,
  ])
  const payoutsLedger = {
    sentCount: sentAgg._count._all,
    sentCents: sentAgg._sum.amountCents ?? 0,
    failedCount,
    negativeProducers: Number(negativeRows[0]?.count ?? 0),
  }

  const recentPaymentRows = await prisma.payment.findMany({
    where: {
      status: { in: ['SUCCEEDED', 'REFUNDED'] },
      artist: userWhere,
      ...(start ? { createdAt: { gte: start } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      createdAt: true,
      amountCents: true,
      applicationFeeCents: true,
      producerAmountCents: true,
      status: true,
      refundedAt: true,
      artist: { select: { username: true } },
      beat: { select: { title: true, producer: { select: { username: true } } } },
    },
  })
  const recentPayments = recentPaymentRows.map(row => ({
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    beatTitle: row.beat.title,
    buyer: row.artist.username,
    producer: row.beat.producer.username,
    amountCents: row.amountCents,
    applicationFeeCents: row.applicationFeeCents,
    producerAmountCents: row.producerAmountCents,
    status: row.status as 'SUCCEEDED' | 'REFUNDED',
    refundedAt: row.refundedAt?.toISOString() ?? null,
  }))

  // ---- daily series (signups / streams / purchases) ----
  const signupsRows = await prisma.user.findMany({
    where: { ...userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    select: { createdAt: true },
  })
  const streamsRows = await prisma.engagementEvent.findMany({
    where: { type: 'STREAM', user: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    select: { createdAt: true },
  })
  const purchaseRows = await prisma.payment.findMany({
    where: { status: 'SUCCEEDED', artist: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    select: { createdAt: true },
  })

  const series = {
    signups: dailySeries(signupsRows.map(r => r.createdAt)),
    streams: dailySeries(streamsRows.map(r => r.createdAt)),
    purchases: dailySeries(purchaseRows.map(r => r.createdAt)),
  }

  // ---- top 10 ----
  const streamEvents = await prisma.engagementEvent.findMany({
    where: { type: 'STREAM', user: userWhere, ...(start ? { createdAt: { gte: start } } : {}) },
    select: { beatId: true },
  })
  const streamsByBeat = new Map<string, number>()
  for (const event of streamEvents) {
    streamsByBeat.set(event.beatId, (streamsByBeat.get(event.beatId) ?? 0) + 1)
  }
  const beatIds = [...streamsByBeat.keys()]
  const beatRows = beatIds.length
    ? await prisma.beat.findMany({
        where: { id: { in: beatIds }, producer: userWhere },
        select: { id: true, title: true, producer: { select: { id: true, name: true } } },
      })
    : []
  const topBeats = beatRows
    .map(beat => ({
      id: beat.id,
      title: beat.title,
      producer: beat.producer.name,
      streams: streamsByBeat.get(beat.id) ?? 0,
    }))
    .sort((a, b) => b.streams - a.streams)
    .slice(0, 10)

  const streamsByProducer = new Map<string, number>()
  for (const beat of beatRows) {
    const count = streamsByBeat.get(beat.id) ?? 0
    if (count > 0) {
      streamsByProducer.set(
        beat.producer.id,
        (streamsByProducer.get(beat.producer.id) ?? 0) + count
      )
    }
  }
  const producerIds = [...streamsByProducer.keys()]
  const producerRows = producerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: producerIds }, ...userWhere },
        select: { id: true, name: true },
      })
    : []
  const topProducers = producerRows
    .map(producer => ({ id: producer.id, name: producer.name, streams: streamsByProducer.get(producer.id) ?? 0 }))
    .sort((a, b) => b.streams - a.streams)
    .slice(0, 10)

  return {
    range,
    includeDev,
    users: { total: totalUsers, producers, artists, newInRange: newUsers },
    activeUsers: activeUsers.length,
    beats: { total: totalBeats, newInRange: newBeats },
    engagement,
    commerce,
    payoutsStatusCounts,
    payouts: payoutsLedger,
    recentPayments,
    feedRefreshes,
    series,
    topBeats,
    topProducers,
  }
}

/** Bucket timestamps into UTC calendar days; empty days stay absent. */
function dailySeries(dates: Date[]): DailyPoint[] {
  const buckets = new Map<string, number>()
  for (const date of dates) {
    const key = new Date(date).toISOString().slice(0, 10)
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  return [...buckets.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, count]) => ({ date, count }))
}
