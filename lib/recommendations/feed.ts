import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { beatInclude, shapeBeat } from '../beats.ts'
import type { ShapedBeat } from '../beats.ts'
import {
  COLD_POPULARITY_WEIGHT,
  COLD_RECENCY_WEIGHT,
  COLD_SIMILARITY_WEIGHT,
  COLD_START_MIN_EVENTS,
  EVENT_WEIGHTS,
  EVENT_WINDOW_DAYS,
  FEED_CURSOR_MAX_IDS,
  FEED_EXPLORE_RANDOM_SLOTS,
  FEED_EXPLORE_SLOTS,
  FEED_NEW_BEAT_SLOTS,
  FEED_PAGE_SIZE,
  FEED_RANKED_SLOTS,
  MAX_BEATS_PER_PRODUCER,
  NEW_BEAT_IMPRESSION_EVENT_TYPES,
  NEW_BEAT_POSITIVE_EVENT_TYPES,
  RECENCY_ZERO_DAYS,
  SEEN_EXCLUSION_DAYS,
  VECTOR_DIM,
  type EventTypeName,
} from './constants.ts'
import { buildContext, daysSince, positiveEngagerCounts, rankCandidates, scoreBeat } from './scoring.ts'
import { buildMultiHot, vectorToString } from './vectors.ts'
import { applyProducerDecay } from './producerDecay.ts'
import { diversify } from './diversify.ts'
import { createRng, randomSeed, weightedSample, type Rng } from './random.ts'
import { pickNewBeat } from './newBeat.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const EPSILON = 1e-9

export class FeedTagNotFoundError extends Error {}

/**
 * Opaque cursor = base64url JSON { s: [beatIds delivered so far] }. Carrying
 * ids (not offsets) guarantees zero duplicate beats across pages of one
 * client session even when the rest of the pool reshuffles. Capped at the
 * most recent FEED_CURSOR_MAX_IDS ids when encoding — older beats drop off
 * the cursor but stay excluded by the 7-day engagement rule (they earned
 * STREAM or SKIP events when delivered).
 */
type CursorPayload = { s: string[] }

function encodeCursor(seen: string[]): string {
  const capped = seen.slice(-FEED_CURSOR_MAX_IDS)
  return Buffer.from(JSON.stringify({ s: capped } satisfies CursorPayload), 'utf8').toString('base64url')
}

function decodeCursor(cursor: string | null | undefined): string[] {
  if (!cursor) return []
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as CursorPayload
    if (!Array.isArray(parsed.s)) return []
    return parsed.s.filter(id => typeof id === 'string' && /^[a-z0-9]+$/i.test(id))
  } catch {
    return []
  }
}

/** Exclusions shared by ranked, explore, and tag pools: own beats, sold
 *  exclusives, anything the user engaged with in the last SEEN_EXCLUSION_DAYS,
 *  plus any ids already delivered in this session (cursor). */
function exclusionsWhere(userId: string, excludedIds: string[], since: Date) {
  return {
    producerId: { not: userId },
    exclusiveSold: false,
    id: { notIn: excludedIds },
    events: {
      none: {
        userId,
        createdAt: { gte: since },
      },
    },
  } as const
}

/** cold-start base score: weighted sum of popularity and recency (both unit-range). */
function coldBaseScore(
  beat: { id: string; createdAt: Date | string },
  eventCountsPerBeat: Record<string, number>,
  maxEventCount: number,
): number {
  const popularity =
    maxEventCount > 0 ? (eventCountsPerBeat[beat.id] ?? 0) / maxEventCount : 0
  const age = daysSince(beat.createdAt)
  const recency = age >= RECENCY_ZERO_DAYS ? 0 : 1 - age / RECENCY_ZERO_DAYS
  return COLD_POPULARITY_WEIGHT * popularity + COLD_RECENCY_WEIGHT * recency
}

const NON_ZERO_EVENT_TYPES = (Object.keys(EVENT_WEIGHTS) as EventTypeName[]).filter(
  type => (EVENT_WEIGHTS[type] ?? 0) !== 0,
)

/**
 * Cold start whenever the user has no taste vector, or fewer than
 * COLD_START_MIN_EVENTS non-zero-weight events inside EVENT_WINDOW_DAYS.
 * Weight-0 STREAMs never advance the gate.
 */
async function isColdStart(userId: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${userId}`
  if (!rows[0]?.v) return true
  const windowStart = new Date(Date.now() - EVENT_WINDOW_DAYS * DAY_MS)
  const eventCount = await prisma.engagementEvent.count({
    where: {
      userId,
      type: { in: NON_ZERO_EVENT_TYPES },
      createdAt: { gte: windowStart },
    },
  })
  return eventCount < COLD_START_MIN_EVENTS
}

/** Temporary vector from the user's signup interests — never stored as tasteVector. */
async function getInterestVector(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { interests: { select: { vectorIndex: true } } },
  })
  const vector = buildMultiHot((user?.interests ?? []).map(tag => tag.vectorIndex))
  return vector === null ? null : vectorToString(vector)
}

/** Cosine similarity of each beat's tagVector to a temporary vector. */
async function similarityToVector(
  vector: string | null,
  beatIds: string[],
): Promise<Map<string, number>> {
  const ids = safeIds(beatIds)
  if (!vector || ids.length === 0) return new Map()
  const rows = await prisma.$queryRaw<Array<{ id: string; sim: number | null }>>`
    SELECT b.id, 1 - (b."tagVector" <=> ${vector}::vector) AS sim
    FROM "Beat" b
    WHERE b."tagVector" IS NOT NULL
      AND b.id IN (${sqlIdList(ids)})`
  const map = new Map<string, number>()
  for (const row of rows) {
    if (row.sim !== null) map.set(row.id, Number(row.sim))
  }
  return map
}

/** Cold-start score: interest-tag similarity blended with popularity × recency. */
function coldScore(
  beat: { id: string; createdAt: Date | string },
  counts: Record<string, number>,
  max: number,
  sims: Map<string, number>,
): number {
  const base = coldBaseScore(beat, counts, max)
  const rawSimilarity = sims.get(beat.id)
  if (rawSimilarity === undefined) return base
  const similarity = Math.min(Math.max(rawSimilarity, 0), 1)
  return COLD_SIMILARITY_WEIGHT * similarity + (1 - COLD_SIMILARITY_WEIGHT) * base
}

async function eventCountsFor(beatIds: string[]): Promise<{
  counts: Record<string, number>
  max: number
}> {
  const counts = await positiveEngagerCounts(
    beatIds,
    new Date(Date.now() - EVENT_WINDOW_DAYS * DAY_MS),
  )
  const max = Math.max(0, ...Object.values(counts))
  return { counts, max }
}

/** Impression proxy per beat (all engagement rows) for baseline MMR exposure decay. */
async function beatImpressionCounts(beatIds: string[]): Promise<Record<string, number>> {
  const ids = Array.from(new Set(safeIds(beatIds)))
  const counts: Record<string, number> = {}
  if (ids.length === 0) return counts
  const rows = await prisma.$queryRaw<Array<{ beatId: string; n: bigint | number }>>`
    SELECT e."beatId" AS "beatId", COUNT(*) AS n
    FROM "EngagementEvent" e
    WHERE e."beatId" IN (${Prisma.join(ids.map(id => Prisma.sql`${id}`))})
    GROUP BY e."beatId"`
  for (const row of rows) counts[row.beatId] = Number(row.n)
  return counts
}

/** Total engagement events across each producer's catalog (baseline newness signal). */
async function producerEventCounts(producerIds: string[]): Promise<Record<string, number>> {
  const ids = Array.from(new Set(safeIds(producerIds)))
  const counts: Record<string, number> = {}
  if (ids.length === 0) return counts
  const rows = await prisma.$queryRaw<Array<{ producerId: string; n: bigint | number }>>`
    SELECT b."producerId" AS "producerId", COUNT(*) AS n
    FROM "EngagementEvent" e
    JOIN "Beat" b ON b.id = e."beatId"
    WHERE b."producerId" IN (${Prisma.join(ids.map(id => Prisma.sql`${id}`))})
    GROUP BY b."producerId"`
  for (const row of rows) counts[row.producerId] = Number(row.n)
  return counts
}

/** Eval-only variant selector (never passed by production route). */
export type EvalVariant = 'baseline' | 'change1' | 'change2' | 'both'

/** Session producers already shown: count producers of beats already in the cursor. */
async function producerCountsForCursoredBeats(cursorBeatIds: string[]): Promise<Record<string, number>> {
  const ids = Array.from(new Set(safeIds(cursorBeatIds)))
  const counts: Record<string, number> = {}
  if (ids.length === 0) return counts
  const rows = await prisma.beat.findMany({
    where: { id: { in: ids } },
    select: { producerId: true },
  })
  for (const row of rows) {
    counts[row.producerId] = (counts[row.producerId] ?? 0) + 1
  }
  return counts
}

async function fetchBeatRows(ids: string[]) {
  const rows = await prisma.beat.findMany({
    where: { id: { in: ids } },
    include: beatInclude,
  })
  return new Map(rows.map(row => [row.id, row]))
}

function safeIds(ids: string[]): string[] {
  return ids.filter(id => /^[a-z0-9]+$/i.test(id))
}

function sqlIdList(ids: string[]) {
  return Prisma.join(safeIds(ids).map(id => Prisma.sql`${id}`))
}

/** Slots with real weight in the user's taste vector — "zero affinity" is
 *  defined against these (calls the vector through ::text, per pgvector). */
async function getNonZeroTasteSlots(userId: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${userId}`
  const text = rows[0]?.v
  if (!text) return []
  const values = text.replace('[', '').replace(']', '').split(',').map(Number)
  const slots: number[] = []
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] ?? 0) > EPSILON) slots.push(i)
  }
  return slots
}

/** Random explore beats: every tag on the beat must sit outside the user's
 *  (non-zero) taste slots; same exclusions; session-seen ids excluded.
 *  Seeded sampling: eligible ids ordered by id, sampled via rng. */
async function exploreBeats(
  userId: string,
  excludedIds: string[],
  limit: number,
  rng: Rng,
): Promise<string[]> {
  if (limit <= 0) return []
  const since = new Date(Date.now() - SEEN_EXCLUSION_DAYS * DAY_MS)
  const nonZeroSlots = await getNonZeroTasteSlots(userId)

  const seenIds = safeIds([...excludedIds])
  // slot indexes are validated integers before touching SQL text; renders as
  // IN (0,7,8,...) — note NOT a row-value record: the raw fragment must NOT
  // add its own parentheses around a plain CSV list
  const slotList = nonZeroSlots.filter(n => Number.isInteger(n) && n >= 0 && n < VECTOR_DIM)
  const slotCsv = slotList.join(',')

  const tagGate =
    slotList.length > 0
      ? Prisma.sql`AND NOT EXISTS (
          SELECT 1 FROM "_BeatToTag" j JOIN "Tag" t ON t.id = j."B"
          WHERE j."A" = b.id AND t."vectorIndex" IN (${Prisma.raw(slotCsv)}))`
      : Prisma.empty

  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT b.id
    FROM "Beat" b
    WHERE b."tagVector" IS NOT NULL
      AND b."producerId" <> ${userId}
      AND NOT b."exclusiveSold"
      AND b.id NOT IN (
        SELECT e."beatId" FROM "EngagementEvent" e
        WHERE e."userId" = ${userId} AND e."createdAt" >= ${since}
      )
      ${seenIds.length > 0 ? Prisma.sql`AND b.id NOT IN (${sqlIdList(seenIds)})` : Prisma.empty}
      ${tagGate}
    ORDER BY b.id ASC`

  const pool = rows.map(row => row.id)
  const take = Math.min(limit, pool.length)
  for (let i = 0; i < take; i++) {
    const j = i + Math.floor(rng() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, take)
}

type NewBeatStat = { impressions: number; positiveUsers: number }

/** All-time impression/positive-user counts per beat, producer's own events excluded. */
export async function newBeatStatsFor(beatIds: string[]): Promise<Record<string, NewBeatStat>> {
  const ids = Array.from(new Set(safeIds(beatIds)))
  const stats: Record<string, NewBeatStat> = {}
  if (ids.length === 0) return stats

  const impressionTypes = NEW_BEAT_IMPRESSION_EVENT_TYPES.map(type => Prisma.sql`${type}`)
  const positiveTypes = NEW_BEAT_POSITIVE_EVENT_TYPES.map(type => Prisma.sql`${type}`)
  const CHUNK = 500
  for (let offset = 0; offset < ids.length; offset += CHUNK) {
    const chunk = ids.slice(offset, offset + CHUNK)
    const rows = await prisma.$queryRaw<
      Array<{ beatId: string; impressions: bigint | number; positiveUsers: bigint | number }>
    >`
      SELECT e."beatId" AS "beatId",
             COUNT(*) FILTER (WHERE e."type"::text IN (${Prisma.join(impressionTypes)})) AS "impressions",
             COUNT(DISTINCT e."userId") FILTER (WHERE e."type"::text IN (${Prisma.join(positiveTypes)})) AS "positiveUsers"
      FROM "EngagementEvent" e
      JOIN "Beat" b ON b.id = e."beatId"
      WHERE e."beatId" IN (${Prisma.join(chunk.map(id => Prisma.sql`${id}`))})
        AND b."producerId" <> e."userId"
      GROUP BY e."beatId"`
    for (const row of rows) {
      stats[row.beatId] = {
        impressions: Number(row.impressions),
        positiveUsers: Number(row.positiveUsers),
      }
    }
  }
  return stats
}

/** Pick the new-beat slot: eligible exclusions-only pool, highest beta draw. */
async function pickNewBeatSlot(
  userId: string,
  excludedIds: string[],
  since: Date,
  rng: Rng,
): Promise<string | null> {
  const eligible = await prisma.beat.findMany({
    where: exclusionsWhere(userId, excludedIds, since),
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  if (eligible.length === 0) return null
  const stats = await newBeatStatsFor(eligible.map(row => row.id))
  const picked = pickNewBeat(
    eligible.map(row => ({
      beatId: row.id,
      impressions: stats[row.id]?.impressions ?? 0,
      positiveUsers: stats[row.id]?.positiveUsers ?? 0,
    })),
    rng,
  )
  return picked?.beatId ?? null
}

export type FeedPageResult = {
  beats: ShapedBeat[]
  nextCursor: string | null
  coldStart: boolean
  /** true when the page came from the fallback tiers (nothing new was left,
   *  so the user is being shown beats they've already seen this session) */
  caughtUp: boolean
}

/**
 * Following feed (Prompt 13): the newest beats from producers the user
 * follows, chronologically — NO recommendation ranking, NO 7-day "already
 * engaged" exclusion (users always see what the people they follow posted,
 * including beats they engaged with). Own beats and sold exclusives are
 * excluded, matching the For You feed. Keyset pagination on (createdAt, id)
 * with its own cursor format (never reuse the For You cursor of beat IDs).
 * Beats newer than `seenAt` carry isNew: true.
 */
export async function getFollowingPage(
  userId: string,
  opts: { cursor?: string | null; seenAt?: Date | null } = {}
): Promise<FeedPageResult> {
  // keyset cursor: base64url JSON { k: [createdAtISO, id] }
  let keyset: { at: Date; id: string } | null = null
  if (opts.cursor) {
    try {
      const parsed = JSON.parse(Buffer.from(opts.cursor, 'base64url').toString('utf8')) as {
        k?: [string, string]
      }
      if (Array.isArray(parsed.k) && parsed.k.length === 2 && typeof parsed.k[0] === 'string' && typeof parsed.k[1] === 'string') {
        const at = new Date(parsed.k[0])
        if (!Number.isNaN(at.getTime()) && /^[a-z0-9]+$/i.test(parsed.k[1])) {
          keyset = { at, id: parsed.k[1] }
        }
      }
    } catch {
      keyset = null
    }
  }

  const followed = await prisma.follow.findMany({
    where: { followerId: userId },
    select: { followingId: true },
  })
  const followedIds = followed.map(row => row.followingId)

  if (followedIds.length === 0) {
    return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
  }

  const rows = await prisma.beat.findMany({
    where: {
      producerId: { in: followedIds },
      exclusiveSold: false,
      ...(keyset
        ? {
            OR: [
              { createdAt: { lt: keyset.at } },
              { createdAt: keyset.at, id: { lt: keyset.id } },
            ],
          }
        : {}),
    },
    include: beatInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: FEED_PAGE_SIZE,
  })

  if (rows.length === 0) {
    return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
  }

  const seenAt = opts.seenAt ?? null
  const beats: ShapedBeat[] = []
  for (const row of rows) {
    const shaped = await shapeBeat(row)
    // never opened the tab → everything is new
    if (seenAt === null || row.createdAt > seenAt) shaped.isNew = true
    beats.push(shaped)
  }

  const last = rows[rows.length - 1]!
  const hasMore = rows.length >= FEED_PAGE_SIZE
  return {
    beats,
    nextCursor: hasMore
      ? Buffer.from(JSON.stringify({ k: [last.createdAt.toISOString(), last.id] })).toString('base64url')
      : null,
    coldStart: false,
    caughtUp: false,
  }
}

/**
 * One page of the personalized feed.
 *
 * - personalized: FEED_RANKED_SLOTS via rankCandidates + random explore beats
 *   (tags with zero affinity only) until FEED_PAGE_SIZE.
 * - cold start (fewer than COLD_START_MIN_EVENTS events): ranked slots are
 *   populated by popularity × recency instead of similarity; switches to full
 *   scoring automatically once the threshold is crossed.
 * - refresh: instead of the strict top slots, the top 3× FEED_PAGE_SIZE
 *   candidates are sampled with a weighted random draw (higher score = more
 *   likely) so each refresh feels different. Normal ordering is untouched.
 * - tag mode:?tag=<name> — tag-scoped beats only, no explore slots, ranked by
 *   the same scoring (popularity × recency while cold). Throws
 *   FeedTagNotFoundError when the tag does not exist (route maps to 404).
 *
 * Cursor pagination dedupes beats across pages of one session (capped at the
 * most recent FEED_CURSOR_MAX_IDS ids). caughtUp=true marks fallback pages
 * where nothing new was left and previously-seen beats are being replayed.
 */
export async function getFeedPage(
  userId: string,
  opts: {
    cursor?: string | null
    tag?: string | null
    refresh?: boolean
    seed?: number
    /** Eval-only comparison selector; production route never sets this. */
    evalVariant?: EvalVariant
  } = {},
): Promise<FeedPageResult> {
  const variant: EvalVariant = opts.evalVariant ?? 'both'
  const useDecay = variant === 'change1' || variant === 'both'
  const useNewBeatSlot = variant === 'change2' || variant === 'both'
  const seen = decodeCursor(opts.cursor)
  const since = new Date(Date.now() - SEEN_EXCLUSION_DAYS * DAY_MS)
  const rng = createRng(opts.seed ?? randomSeed())
  const followed = await prisma.follow.findMany({
    where: { followerId: userId },
    select: { followingId: true },
  })
  const followedProducerIds = followed.map(row => row.followingId)
  // session producer counts: earlier pages' beats are the ids already in the cursor
  const sessionProducerCounts = await producerCountsForCursoredBeats(seen)

  // ---------------- tag mode ----------------
  if (opts.tag) {
    const tagName = opts.tag.trim().toLowerCase()
    const tag = await prisma.tag.findUnique({ where: { name: tagName } })
    if (!tag) throw new FeedTagNotFoundError('Tag not found')

    const rows = await prisma.beat.findMany({
      where: {
        tags: { some: { id: tag.id } },
        ...exclusionsWhere(userId, seen, since),
      },
      include: beatInclude,
    })

    if (rows.length === 0) {
      return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
    }

    const coldStart = await isColdStart(userId)
    const scoreMap = new Map<string, number>()

    if (coldStart) {
      const { counts, max } = await eventCountsFor(rows.map(row => row.id))
      const interestVector = await getInterestVector(userId)
      const sims = await similarityToVector(interestVector, rows.map(row => row.id))
      for (const row of rows) scoreMap.set(row.id, coldScore(row, counts, max, sims))
      rows.sort(
        (a, b) =>
          scoreMap.get(b.id)! - scoreMap.get(a.id)! ||
          +new Date(b.createdAt) - +new Date(a.createdAt),
      )
    } else {
      const ids = rows.map(row => row.id)
      const simRows = await prisma.$queryRaw<Array<{ id: string; sim: number | null }>>`
        SELECT b.id, 1 - (b."tagVector" <=> u."tasteVector") AS sim
        FROM "Beat" b CROSS JOIN "User" u
        WHERE u.id = ${userId} AND u."tasteVector" IS NOT NULL
          AND b.id IN (${sqlIdList(ids)})`
      const simMap = new Map(simRows.map(row => [row.id, Number(row.sim)]))

      const candidates = rows.map(row => ({
        beatId: row.id,
        similarity: simMap.get(row.id) ?? 0,
      }))
      const context = await buildContext(userId, candidates, followedProducerIds)
      const scored = rows
        .map(row => ({
          id: row.id,
          score: scoreBeat(userId, row, simMap.get(row.id) ?? 0, context),
        }))
        .sort((a, b) => b.score - a.score)
      for (const entry of scored) scoreMap.set(entry.id, entry.score)
      const orderMap = new Map(scored.map((entry, index) => [entry.id, index]))
      rows.sort((a, b) => orderMap.get(a.id)! - orderMap.get(b.id)!)
    }

    let pageIds: string[]
    if (useDecay) {
      // producer decay re-rank, then slice to one page (pagination via cursor)
      const rankedCandidates = rows.map(row => ({
        beatId: row.id,
        producerId: row.producerId,
        score: scoreMap.get(row.id) ?? 0,
      }))
      pageIds = applyProducerDecay(rankedCandidates, sessionProducerCounts)
        .slice(0, FEED_PAGE_SIZE)
        .map(item => item.beatId)
    } else {
      // baseline MMR diversity
      const rankedCandidates = rows
        .map(row => ({
          beatId: row.id,
          producerId: row.producerId,
          tags: row.tags.map(tag => tag.name),
          score: scoreMap.get(row.id) ?? 0,
        }))
        .slice(0, 3 * FEED_PAGE_SIZE)
      const diversityContext = {
        beatImpressions: await beatImpressionCounts(rankedCandidates.map(item => item.beatId)),
        producerEvents: await producerEventCounts(rankedCandidates.map(item => item.producerId)),
      }
      pageIds = diversify(rankedCandidates, FEED_PAGE_SIZE, diversityContext).map(
        item => item.beatId,
      )
    }
    const rowById = new Map(rows.map(row => [row.id, row]))
    const pageRows = pageIds
      .map(id => rowById.get(id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
    const hasMore = rows.length > FEED_PAGE_SIZE
    return {
      beats: await Promise.all(pageRows.map(shapeBeat)),
      nextCursor: hasMore ? encodeCursor([...seen, ...pageIds]) : null,
      coldStart,
      caughtUp: false,
    }
  }

  // ---------------- personalized mode ----------------
  const coldStart = await isColdStart(userId)

  const rankedIds: string[] = []

  if (coldStart) {
    // base score blended with similarity to signup interests, over the entire
    // eligible pool; decay (both/change1) or baseline MMR before slicing
    const pool = await prisma.beat.findMany({
      where: exclusionsWhere(userId, seen, since),
      select: { id: true, createdAt: true, producerId: true, tags: { select: { name: true } } },
    })
    const { counts, max } = await eventCountsFor(pool.map(beat => beat.id))
    const interestVector = await getInterestVector(userId)
    const sims = await similarityToVector(interestVector, pool.map(beat => beat.id))
    const scoredPool = pool
      .map(beat => ({
        beatId: beat.id,
        producerId: beat.producerId,
        tags: beat.tags.map(tag => tag.name),
        score: coldScore(beat, counts, max, sims),
        createdAt: beat.createdAt,
      }))
      .sort(
        (a, b) =>
          b.score - a.score || +new Date(b.createdAt) - +new Date(a.createdAt),
      )
    if (useDecay) {
      const decayedPool = applyProducerDecay(scoredPool, sessionProducerCounts)
      const picked = opts.refresh
        ? weightedSample(
            decayedPool.slice(0, 3 * FEED_PAGE_SIZE).map(item => ({
              item,
              weight: Math.max(item.adjustedScore, 1e-6),
            })),
            FEED_RANKED_SLOTS,
            rng,
          )
        : decayedPool.slice(0, FEED_RANKED_SLOTS)
      rankedIds.push(...picked.map(item => item.beatId))
    } else {
      const poolCandidates = scoredPool.slice(0, 3 * FEED_PAGE_SIZE)
      const diversityContext = {
        beatImpressions: await beatImpressionCounts(poolCandidates.map(item => item.beatId)),
        producerEvents: await producerEventCounts(poolCandidates.map(item => item.producerId)),
      }
      const selected = poolCandidates.map(({ beatId, producerId, tags, score }) => ({
        beatId,
        producerId,
        tags,
        score,
      }))
      const picked = opts.refresh
        ? diversify(
            weightedSample(
              selected.map(item => ({ item, weight: Math.max(item.score, 1e-6) })),
              FEED_RANKED_SLOTS * MAX_BEATS_PER_PRODUCER,
              rng,
            ),
            FEED_RANKED_SLOTS,
            diversityContext,
          )
        : diversify(selected, FEED_RANKED_SLOTS, diversityContext)
      rankedIds.push(...picked.map(item => item.beatId))
    }
  } else {
    const ranked = await rankCandidates(userId, { followedProducerIds, excludeBeatIds: seen })
    const candidates = ranked.map(item => ({
      beatId: item.beat.id,
      producerId: item.beat.producerId,
      tags: item.beat.tags,
      score: item.score,
    }))
    if (useDecay) {
      const decayed = applyProducerDecay(
        candidates.map(({ beatId, producerId, score }) => ({ beatId, producerId, score })),
        sessionProducerCounts,
      )
      // a refresh applies decay BEFORE weighted sampling (no randomness otherwise)
      const picked = opts.refresh
        ? weightedSample(
            decayed.slice(0, 3 * FEED_PAGE_SIZE).map(item => ({
              item,
              weight: Math.max(item.adjustedScore, 1e-6),
            })),
            FEED_RANKED_SLOTS,
            rng,
          )
        : decayed.slice(0, FEED_RANKED_SLOTS)
      rankedIds.push(...picked.map(item => item.beatId))
    } else {
      const pool = candidates.slice(0, 3 * FEED_PAGE_SIZE)
      const diversityContext = {
        beatImpressions: await beatImpressionCounts(pool.map(item => item.beatId)),
        producerEvents: await producerEventCounts(pool.map(item => item.producerId)),
      }
      const picked = opts.refresh
        ? diversify(
            weightedSample(
              pool.map(item => ({ item, weight: Math.max(item.score, 1e-6) })),
              FEED_RANKED_SLOTS * MAX_BEATS_PER_PRODUCER,
              rng,
            ),
            FEED_RANKED_SLOTS,
            diversityContext,
          )
        : diversify(pool, FEED_RANKED_SLOTS, diversityContext)
      rankedIds.push(...picked.map(item => item.beatId))
    }
  }

  // explore fills the page remainder:
  // - both/change2: 1 random slot (zero-affinity gate) + 1 new-beat slot
  //   (exclusions only, beta draw, fallback random); extra remainder random
  // - baseline/change1: 2 random gated slots
  const remaining = FEED_PAGE_SIZE - rankedIds.length
  let exploreIds: string[] = []
  if (useNewBeatSlot) {
    const randomSlotCount = Math.min(remaining, FEED_EXPLORE_RANDOM_SLOTS)
    const randomExploreIds = await exploreBeats(userId, [...seen, ...rankedIds], randomSlotCount, rng)
    const newBeatIds: string[] = []
    const newBeatSlots = remaining >= FEED_EXPLORE_SLOTS
      ? Math.min(FEED_NEW_BEAT_SLOTS, remaining - randomSlotCount)
      : 0
    if (newBeatSlots > 0) {
      const excludedForNew = [...seen, ...rankedIds, ...randomExploreIds]
      const pickedNew = await pickNewBeatSlot(userId, excludedForNew, since, rng)
      if (pickedNew) {
        newBeatIds.push(pickedNew)
      } else {
        newBeatIds.push(...(await exploreBeats(userId, excludedForNew, newBeatSlots, rng)))
      }
    }
    exploreIds = [...randomExploreIds, ...newBeatIds]
  } else {
    const exploreCount = remaining >= FEED_EXPLORE_SLOTS ? FEED_EXPLORE_SLOTS : remaining
    exploreIds = await exploreBeats(userId, [...seen, ...rankedIds], exploreCount, rng)
  }
  let topUp: string[] = []
  if (rankedIds.length + exploreIds.length < FEED_PAGE_SIZE) {
    topUp = await exploreBeats(
      userId,
      [...seen, ...rankedIds, ...exploreIds],
      FEED_PAGE_SIZE - rankedIds.length - exploreIds.length,
      rng,
    )
  }

  const pageIds = [...rankedIds, ...exploreIds, ...topUp]
  if (pageIds.length === 0) {
    return { beats: [], nextCursor: null, coldStart, caughtUp: false }
  }

  const rowsById = await fetchBeatRows(pageIds)
  const beats: ShapedBeat[] = []
  for (const id of pageIds) {
    const row = rowsById.get(id)
    if (row) beats.push(await shapeBeat(row))
  }

  // No beats loaded at all — but the DB has beats? The strict rules (7-day
  // seen-exclusion + zero-affinity explore) can empty out a small feed for a
  // user who recently engaged with everything. Fallback tier: relax the seen
  // rule and the affinity gate (own beats and sold exclusives stay out),
  // ranked by popularity × recency. A feed must not go blank while unowned,
  // unsold beats exist. Marked caughtUp so the client can say so.
  if (beats.length === 0) {
    const fallbackRows = await prisma.beat.findMany({
      where: { producerId: { not: userId }, exclusiveSold: false, id: { notIn: seen } },
      include: beatInclude,
      orderBy: { createdAt: 'desc' },
      take: FEED_PAGE_SIZE,
    })
    if (fallbackRows.length === 0) {
      // last resort: the user owns every beat on the platform — show their
      // library rather than a blank page (sold exclusives still excluded)
      fallbackRows.push(
        ...(await prisma.beat.findMany({
          where: { exclusiveSold: false },
          include: beatInclude,
          orderBy: { createdAt: 'desc' },
          take: FEED_PAGE_SIZE,
        })),
      )
    }
    if (fallbackRows.length > 0) {
      const { counts, max } = await eventCountsFor(fallbackRows.map(row => row.id))
      fallbackRows.sort(
        (a, b) =>
          coldBaseScore(b, counts, max) - coldBaseScore(a, counts, max) ||
          +new Date(b.createdAt) - +new Date(a.createdAt),
      )
      const fallbackBeats = await Promise.all(fallbackRows.map(shapeBeat))
      return { beats: fallbackBeats, nextCursor: null, coldStart, caughtUp: true }
    }
  }

  const hasMore = pageIds.length >= FEED_PAGE_SIZE
  return {
    beats,
    nextCursor: hasMore && beats.length >= FEED_PAGE_SIZE
      ? encodeCursor([...seen, ...beats.map(b => b.id)])
      : null,
    coldStart,
    caughtUp: false,
  }
}
