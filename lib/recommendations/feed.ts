import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { beatInclude, shapeBeat } from '../beats.ts'
import { publicBeatSql, publicBeatWhere } from '../beat-visibility.ts'
import type { ShapedBeat } from '../beats.ts'
import {
  COLD_POPULARITY_WEIGHT,
  COLD_RECENCY_WEIGHT,
  COLD_SIMILARITY_WEIGHT,
  COLD_START_MIN_EVENTS,
  EVENT_WEIGHTS,
  EVENT_WINDOW_DAYS,
  FEED_CURSOR_MAX_IDS,
  FEED_EXPLORE_SLOTS,
  FEED_PAGE_SIZE,
  FEED_RANKED_SLOTS,
  MAX_BEATS_PER_PRODUCER,
  RECENCY_ZERO_DAYS,
  SEEN_EXCLUSION_DAYS,
  VECTOR_DIM,
  type EventTypeName,
} from './constants.ts'
import { buildContext, daysSince, positiveEngagerCounts, rankCandidates, scoreBeat } from './scoring.ts'
import { buildMultiHot, vectorToString } from './vectors.ts'
import { diversify, pickExploreWithProducerCap } from './diversify.ts'
import { createRng, randomSeed, weightedSample, type Rng } from './random.ts'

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
 *  anything explicitly marked NOT_INTERESTED (permanent), plus any ids already
 *  delivered in this session (cursor). */
function exclusionsWhere(userId: string, excludedIds: string[], since: Date) {
  return {
    ...publicBeatWhere,
    producerId: { not: userId },
    exclusiveSold: false,
    id: { notIn: excludedIds },
    events: {
      none: {
        userId,
        OR: [{ createdAt: { gte: since } }, { type: 'NOT_INTERESTED' as const }],
      },
    },
  }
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
      AND ${publicBeatSql}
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



async function fetchBeatRows(ids: string[]) {
  const rows = await prisma.beat.findMany({
    where: {
      id: { in: ids },
      ...publicBeatWhere,
    },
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
  initialProducerCounts: Record<string, number> = {},
): Promise<{ ids: string[]; producerCounts: Record<string, number> }> {
  if (limit <= 0) return { ids: [], producerCounts: { ...initialProducerCounts } }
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

  const rows = await prisma.$queryRaw<Array<{ id: string; producerId: string }>>`
    SELECT b.id, b."producerId" AS "producerId"
    FROM "Beat" b
    WHERE b."tagVector" IS NOT NULL
      AND ${publicBeatSql}
      AND b."producerId" <> ${userId}
      AND NOT b."exclusiveSold"
      AND b.id NOT IN (
        SELECT e."beatId" FROM "EngagementEvent" e
        WHERE e."userId" = ${userId}
          AND (e."createdAt" >= ${since} OR e."type"::text = 'NOT_INTERESTED')
      )
      ${seenIds.length > 0 ? Prisma.sql`AND b.id NOT IN (${sqlIdList(seenIds)})` : Prisma.empty}
      ${tagGate}
    ORDER BY b.id ASC`

  const selected = pickExploreWithProducerCap(
    rows,
    limit,
    initialProducerCounts,
    MAX_BEATS_PER_PRODUCER,
    rng,
  )
  return {
    ids: selected.picked.map(row => row.id),
    producerCounts: selected.producerCounts,
  }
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
      ...publicBeatWhere,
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
    take: FEED_PAGE_SIZE + 1,
  })

  if (rows.length === 0) {
    return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
  }

  const hasMore = rows.length > FEED_PAGE_SIZE
  const pageRows = hasMore ? rows.slice(0, FEED_PAGE_SIZE) : rows
  const seenAt = opts.seenAt ?? null
  const beats: ShapedBeat[] = []
  for (const row of pageRows) {
    const shaped = await shapeBeat(row)
    // never opened the tab → everything is new
    if (seenAt === null || row.createdAt > seenAt) shaped.isNew = true
    beats.push(shaped)
  }

  const last = pageRows[pageRows.length - 1]!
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
 *   likely) so each refresh feels different. Refresh starts from the top of
 *   the ranked pool and ignores any pagination cursor, so it still matches
 *   the user's taste. Normal ordering is untouched.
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
  } = {},
): Promise<FeedPageResult> {
  const seen = opts.refresh ? [] : decodeCursor(opts.cursor)
  const since = new Date(Date.now() - SEEN_EXCLUSION_DAYS * DAY_MS)
  const rng = createRng(opts.seed ?? randomSeed())
  const followed = await prisma.follow.findMany({
    where: { followerId: userId },
    select: { followingId: true },
  })
  const followedProducerIds = followed.map(row => row.followingId)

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
          AND ${publicBeatSql}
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

    // MMR diversity, then slice to one page (pagination via cursor)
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
    const pageIds = diversify(rankedCandidates, FEED_PAGE_SIZE, diversityContext).map(
      item => item.beatId,
    )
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
  const rankedProducerCounts: Record<string, number> = {}
  const countRanked = (picked: Array<{ beatId: string; producerId: string }>) => {
    for (const item of picked) {
      rankedIds.push(item.beatId)
      rankedProducerCounts[item.producerId] =
        (rankedProducerCounts[item.producerId] ?? 0) + 1
    }
  }

  if (coldStart) {
    // base score blended with similarity to signup interests, over the entire
    // eligible pool; MMR diversity before slicing to ranked slots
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
    countRanked(picked)
  } else {
    const ranked = await rankCandidates(userId, { followedProducerIds, excludeBeatIds: seen })
    const candidates = ranked.map(item => ({
      beatId: item.beat.id,
      producerId: item.beat.producerId,
      tags: item.beat.tags,
      score: item.score,
    }))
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
    countRanked(picked)
  }

  // explore fills the page remainder (2 zero-affinity random slots when the
  // pool allows; more when a small DB can't fill ranked slots), respecting the
  // producer counts already used by the ranked slots.
  const remaining = FEED_PAGE_SIZE - rankedIds.length
  const exploreCount = remaining >= FEED_EXPLORE_SLOTS ? FEED_EXPLORE_SLOTS : remaining
  const explore = await exploreBeats(
    userId,
    [...seen, ...rankedIds],
    exploreCount,
    rng,
    rankedProducerCounts,
  )
  const exploreIds = explore.ids
  let producerCountsAfterExplore = explore.producerCounts
  let topUp: string[] = []
  if (rankedIds.length + exploreIds.length < FEED_PAGE_SIZE) {
    const topUpResult = await exploreBeats(
      userId,
      [...seen, ...rankedIds, ...exploreIds],
      FEED_PAGE_SIZE - rankedIds.length - exploreIds.length,
      rng,
      producerCountsAfterExplore,
    )
    topUp = topUpResult.ids
    producerCountsAfterExplore = topUpResult.producerCounts
  }

  const pageIds = [...rankedIds, ...exploreIds, ...topUp]

  const rowsById: Awaited<ReturnType<typeof fetchBeatRows>> =
    pageIds.length > 0 ? await fetchBeatRows(pageIds) : new Map()
  const beats: ShapedBeat[] = []
  for (const id of pageIds) {
    const row = rowsById.get(id)
    if (row) beats.push(await shapeBeat(row))
  }

  // Ranking and explore gave nothing (typically: the user streamed every beat
  // in the last SEEN_EXCLUSION_DAYS, so the strict pool is empty). The feed
  // must not go blank while beats exist: fall back, paged by the cursor.
  if (beats.length === 0) {
    return fallbackPage(userId, seen, coldStart)
  }

  // Pagination must follow the real eligible pool, not the page length:
  // diversify/explore can return a shorter page (< FEED_PAGE_SIZE) while
  // more allowed, undelivered beats still exist.
  const deliveredIds = [...seen, ...beats.map(b => b.id)]
  let hasMore = Boolean(
    await prisma.beat.findFirst({
      where: exclusionsWhere(userId, deliveredIds, since),
      select: { id: true },
    })
  )
  // Strict pool exhausted: keep the chain going into the fallback tier while
  // undelivered unowned, unsold beats remain, so "next" never dead-ends. Only
  // while the cursor can still hold every delivered id (fallback beats are not
  // covered by the 7-day rule, so a dropped id could repeat).
  if (!hasMore && deliveredIds.length <= FEED_CURSOR_MAX_IDS) {
    hasMore = Boolean(
      await prisma.beat.findFirst({
        where: fallbackWhere(userId, deliveredIds),
        select: { id: true },
      })
    )
  }
  return {
    beats,
    nextCursor: hasMore ? encodeCursor(deliveredIds) : null,
    coldStart,
    caughtUp: false,
  }
}

/** Fallback pool: every unowned, unsold beat not already delivered and not
 *  explicitly marked NOT_INTERESTED. */
function fallbackWhere(userId: string, excludedIds: string[]) {
  return {
    ...publicBeatWhere,
    producerId: { not: userId },
    exclusiveSold: false,
    id: { notIn: excludedIds },
    events: { none: { userId, type: 'NOT_INTERESTED' as const } },
  }
}

/**
 * Fallback tier for the personalized feed: relaxes the 7-day seen rule and the
 * affinity gate (own beats and sold exclusives stay out), ranked by
 * popularity × recency. Paged like the main feed: ids already in the cursor
 * are excluded and a cursor is returned while more fallback beats remain.
 * Marked caughtUp so the client can say the user has seen everything new.
 * When nothing is left (or the user owns every unsold beat) the page is empty
 * with no cursor; own beats never appear.
 *
 * No cursor is issued once the delivered ids would exceed FEED_CURSOR_MAX_IDS:
 * the cursor would drop the oldest ids and fallback beats are not excluded by
 * the 7-day rule, so a later page could repeat one.
 */
async function fallbackPage(
  userId: string,
  seen: string[],
  coldStart: boolean,
): Promise<FeedPageResult> {
  const pool = await prisma.beat.findMany({
    where: fallbackWhere(userId, seen),
    select: { id: true, createdAt: true },
  })
  if (pool.length === 0) {
    return { beats: [], nextCursor: null, coldStart, caughtUp: false }
  }

  const { counts, max } = await eventCountsFor(pool.map(row => row.id))
  pool.sort(
    (a, b) =>
      coldBaseScore(b, counts, max) - coldBaseScore(a, counts, max) ||
      +new Date(b.createdAt) - +new Date(a.createdAt) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const pageIds = pool.slice(0, FEED_PAGE_SIZE).map(row => row.id)
  const rowsById = await fetchBeatRows(pageIds)
  const beats: ShapedBeat[] = []
  for (const id of pageIds) {
    const row = rowsById.get(id)
    if (row) beats.push(await shapeBeat(row))
  }

  const deliveredIds = [...seen, ...pageIds]
  const hasMore = pool.length > pageIds.length && deliveredIds.length <= FEED_CURSOR_MAX_IDS
  return {
    beats,
    nextCursor: hasMore ? encodeCursor(deliveredIds) : null,
    coldStart,
    caughtUp: true,
  }
}
