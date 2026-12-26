import { prisma } from '../prisma.ts'
import { beatInclude, shapeBeat, type BeatWithRelations, type ShapedBeat } from '../beats.ts'
import {
  COLD_POPULARITY_WEIGHT,
  COLD_RECENCY_WEIGHT,
  COLD_SIMILARITY_WEIGHT,
  COLD_START_MIN_EVENTS,
  EVENT_WEIGHTS,
  EVENT_WINDOW_DAYS,
  FEED_CANDIDATE_LIMIT,
  FEED_CURSOR_MAX_IDS,
  FEED_EXPLORE_SLOTS,
  FEED_PAGE_SIZE,
  FEED_RANKED_SLOTS,
  MAX_BEATS_PER_PRODUCER,
  RECENCY_ZERO_DAYS,
  type EventTypeName,
} from './constants.ts'
import { buildContext, daysSince, scoreBeat } from './scoring.ts'
import { selectFeedCandidates, hasEligibleCandidate } from './candidates.ts'
import { getFeedStatsForBeats } from './stats.ts'
import { diversify, pickExploreWithProducerCap } from './diversify.ts'
import { createRng, randomSeed, weightedSample, type Rng } from './random.ts'

const DAY_MS = 24 * 60 * 60 * 1000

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

async function fetchBeatRows(ids: string[]): Promise<Map<string, BeatWithRelations>> {
  if (ids.length === 0) return new Map()
  const rows = await prisma.beat.findMany({
    where: {
      id: { in: ids },
    },
    include: beatInclude,
  })
  return new Map(rows.map(row => [row.id, row]))
}

async function diversityContextFor(ids: string[]) {
  const stats = await getFeedStatsForBeats(ids)
  return {
    beatImpressions: stats.impressions,
    producerEvents: stats.producerEvents,
  }
}

async function exploreIds(
  userId: string,
  excludedIds: string[],
  limit: number,
  rng: Rng,
  seed: number | undefined,
  initialProducerCounts: Record<string, number> = {},
): Promise<{ ids: string[]; producerCounts: Record<string, number> }> {
  if (limit <= 0) return { ids: [], producerCounts: { ...initialProducerCounts } }
  const candidates = await selectFeedCandidates({
    userId,
    mode: 'explore',
    excludeBeatIds: excludedIds,
    limit: Math.min(FEED_CANDIDATE_LIMIT, Math.max(100, limit * 20)),
    seed,
  })
  const picked = pickExploreWithProducerCap(
    candidates.map(candidate => ({
      id: candidate.beatId,
      producerId: candidate.producerId,
    })),
    limit,
    initialProducerCounts,
    MAX_BEATS_PER_PRODUCER,
    rng,
  )
  return {
    ids: picked.picked.map(row => row.id),
    producerCounts: picked.producerCounts,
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
      visibility: 'PUBLIC',
      removedAt: null,
      producer: { suspendedAt: null },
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
 * - personalized: FEED_RANKED_SLOTS via the taste-nearest/popular/newest/random
 *   candidate pool + random explore beats (tags with zero affinity only) until
 *   FEED_PAGE_SIZE.
 * - cold start (fewer than COLD_START_MIN_EVENTS events): ranked slots are
 *   populated by interest similarity blended with popularity × recency instead
 *   of taste similarity; switches to full scoring automatically once the
 *   threshold is crossed.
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

    const coldStart = await isColdStart(userId)
    const candidates = await selectFeedCandidates({
      userId,
      mode: 'tag',
      tagId: tag.id,
      cold: coldStart,
      excludeBeatIds: seen,
      limit: FEED_CANDIDATE_LIMIT,
      seed: opts.seed,
    })
    if (candidates.length === 0) {
      return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
    }

    const rowsById = await fetchBeatRows(candidates.map(candidate => candidate.beatId))
    const candidateRows = candidates
      .map(candidate => ({ candidate, row: rowsById.get(candidate.beatId) }))
      .filter((entry): entry is { candidate: (typeof candidates)[number]; row: NonNullable<typeof entry.row> } =>
        Boolean(entry.row),
      )
    if (candidateRows.length === 0) {
      return { beats: [], nextCursor: null, coldStart: false, caughtUp: false }
    }

    const sims = new Map(candidateRows.map(({ candidate }) => [candidate.beatId, candidate.similarity]))
    let scoredRows: Array<{ row: (typeof candidateRows)[number]['row']; score: number; sim: number; index: number }>

    if (coldStart) {
      const stats = await getFeedStatsForBeats(candidateRows.map(({ row }) => row.id))
      const max = Math.max(0, ...Object.values(stats.popularity))
      scoredRows = candidateRows.map(({ candidate, row }, index) => ({
        row,
        sim: candidate.similarity,
        score: coldScore(row, stats.popularity, max, sims),
        index,
      }))
      scoredRows.sort(
        (a, b) =>
          b.score - a.score ||
          +new Date(b.row.createdAt) - +new Date(a.row.createdAt) ||
          a.index - b.index,
      )
    } else {
      const context = await buildContext(
        userId,
        candidates.map(candidate => ({
          beatId: candidate.beatId,
          similarity: candidate.similarity,
        })),
        followedProducerIds,
      )
      scoredRows = candidateRows.map(({ candidate, row }, index) => ({
        row,
        sim: candidate.similarity,
        score: scoreBeat(userId, row, candidate.similarity, context),
        index,
      }))
      scoredRows.sort((a, b) => b.score - a.score || b.sim - a.sim || a.index - b.index)
    }

    const rankedCandidates = scoredRows
      .slice(0, 3 * FEED_PAGE_SIZE)
      .map(({ row, score }) => ({
        beatId: row.id,
        producerId: row.producerId,
        tags: row.tags.map(tagRow => tagRow.name),
        score,
      }))
    const diversityContext = await diversityContextFor(
      rankedCandidates.map(item => item.beatId),
    )
    const pageIds = diversify(rankedCandidates, FEED_PAGE_SIZE, diversityContext).map(
      item => item.beatId,
    )
    const pageRows = pageIds
      .map(id => rowsById.get(id))
      .filter((row): row is NonNullable<typeof row> => Boolean(row))
    const delivered = [...seen, ...pageIds]
    const hasMore = await hasEligibleCandidate({
      userId,
      mode: 'tag',
      tagId: tag.id,
      cold: coldStart,
      excludeBeatIds: delivered,
      limit: 1,
    })
    return {
      beats: await Promise.all(pageRows.map(beat => shapeBeat(beat))),
      nextCursor: hasMore ? encodeCursor(delivered) : null,
      coldStart,
      caughtUp: false,
    }
  }

  // ---------------- personalized / cold-start mode ----------------
  const coldStart = await isColdStart(userId)
  const candidates = await selectFeedCandidates({
    userId,
    mode: coldStart ? 'cold' : 'personalized',
    excludeBeatIds: seen,
    limit: FEED_CANDIDATE_LIMIT,
    seed: opts.seed,
  })
  const rowsById = await fetchBeatRows(candidates.map(candidate => candidate.beatId))
  const candidateRows = candidates
    .map(candidate => ({ candidate, row: rowsById.get(candidate.beatId) }))
    .filter((entry): entry is { candidate: (typeof candidates)[number]; row: NonNullable<typeof entry.row> } =>
      Boolean(entry.row),
    )

  const rankedIds: string[] = []
  const rankedProducerCounts: Record<string, number> = {}
  const countRanked = (picked: Array<{ beatId: string; producerId: string }>) => {
    for (const item of picked) {
      rankedIds.push(item.beatId)
      rankedProducerCounts[item.producerId] =
        (rankedProducerCounts[item.producerId] ?? 0) + 1
    }
  }

  if (candidateRows.length > 0) {
    let scoredPool: Array<{
      beatId: string
      producerId: string
      tags: string[]
      score: number
      createdAt: Date
    }>
    if (coldStart) {
      const stats = await getFeedStatsForBeats(candidateRows.map(({ row }) => row.id))
      const max = Math.max(0, ...Object.values(stats.popularity))
      const sims = new Map(candidateRows.map(({ candidate }) => [candidate.beatId, candidate.similarity]))
      scoredPool = candidateRows
        .map(({ row }) => ({
          beatId: row.id,
          producerId: row.producerId,
          tags: row.tags.map(tag => tag.name),
          score: coldScore(row, stats.popularity, max, sims),
          createdAt: row.createdAt,
        }))
        .sort(
          (a, b) =>
            b.score - a.score || +new Date(b.createdAt) - +new Date(a.createdAt),
        )
    } else {
      const context = await buildContext(
        userId,
        candidates.map(candidate => ({
          beatId: candidate.beatId,
          similarity: candidate.similarity,
        })),
        followedProducerIds,
      )
      scoredPool = candidateRows
        .map(({ candidate, row }, index) => ({
          beatId: row.id,
          producerId: row.producerId,
          tags: row.tags.map(tag => tag.name),
          score: scoreBeat(userId, row, candidate.similarity, context),
          sim: candidate.similarity,
          createdAt: row.createdAt,
          index,
        }))
        .sort((a, b) => b.score - a.score || b.sim - a.sim || a.index - b.index)
        .map(({ beatId, producerId, tags, score, createdAt }) => ({
          beatId,
          producerId,
          tags,
          score,
          createdAt,
        }))
    }

    const pool = scoredPool.slice(0, 3 * FEED_PAGE_SIZE)
    const diversityContext = await diversityContextFor(pool.map(item => item.beatId))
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
  const explore = await exploreIds(
    userId,
    [...seen, ...rankedIds],
    exploreCount,
    rng,
    opts.seed,
    rankedProducerCounts,
  )
  const exploreIdsPicked = explore.ids
  let producerCountsAfterExplore = explore.producerCounts
  let topUp: string[] = []
  if (rankedIds.length + exploreIdsPicked.length < FEED_PAGE_SIZE) {
    const topUpResult = await exploreIds(
      userId,
      [...seen, ...rankedIds, ...exploreIdsPicked],
      FEED_PAGE_SIZE - rankedIds.length - exploreIdsPicked.length,
      rng,
      opts.seed,
      producerCountsAfterExplore,
    )
    topUp = topUpResult.ids
    producerCountsAfterExplore = topUpResult.producerCounts
  }

  const pageIds = [...rankedIds, ...exploreIdsPicked, ...topUp]

  const pageRowsById = pageIds.length > 0 ? await fetchBeatRows(pageIds) : new Map()
  const beats: ShapedBeat[] = []
  for (const id of pageIds) {
    const row = pageRowsById.get(id)
    if (row) beats.push(await shapeBeat(row))
  }

  // Ranking and explore gave nothing (typically: the user streamed every beat
  // in the last SEEN_EXCLUSION_DAYS, so the strict pool is empty). The feed
  // must not go blank while beats exist: fall back, paged by the cursor.
  if (beats.length === 0) {
    return fallbackPage(userId, seen, coldStart, opts.seed)
  }

  // Pagination must follow the real eligible pool, not the page length:
  // diversify/explore can return a shorter page (< FEED_PAGE_SIZE) while
  // more allowed, undelivered beats still exist.
  const deliveredIds = [...seen, ...beats.map(b => b.id)]
  let hasMore = await hasEligibleCandidate({
    userId,
    mode: coldStart ? 'cold' : 'personalized',
    excludeBeatIds: deliveredIds,
    limit: 1,
  })
  // Strict pool exhausted: keep the chain going into the fallback tier while
  // undelivered unowned, unsold beats remain, so "next" never dead-ends. Only
  // while the cursor can still hold every delivered id (fallback beats are not
  // covered by the 7-day rule, so a dropped id could repeat).
  if (!hasMore && deliveredIds.length <= FEED_CURSOR_MAX_IDS) {
    hasMore = await hasEligibleCandidate({
      userId,
      mode: 'fallback',
      excludeBeatIds: deliveredIds,
      limit: 1,
    })
  }
  return {
    beats,
    nextCursor: hasMore ? encodeCursor(deliveredIds) : null,
    coldStart,
    caughtUp: false,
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
  seed?: number,
): Promise<FeedPageResult> {
  const candidates = await selectFeedCandidates({
    userId,
    mode: 'fallback',
    excludeBeatIds: seen,
    limit: FEED_CANDIDATE_LIMIT,
    seed,
  })
  const rowsById = await fetchBeatRows(candidates.map(candidate => candidate.beatId))
  const rows = candidates
    .map(candidate => rowsById.get(candidate.beatId))
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
  if (rows.length === 0) {
    return { beats: [], nextCursor: null, coldStart, caughtUp: false }
  }

  const stats = await getFeedStatsForBeats(rows.map(row => row.id))
  const max = Math.max(0, ...Object.values(stats.popularity))
  rows.sort(
    (a, b) =>
      coldBaseScore(b, stats.popularity, max) - coldBaseScore(a, stats.popularity, max) ||
      +new Date(b.createdAt) - +new Date(a.createdAt) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const pageRows = rows.slice(0, FEED_PAGE_SIZE)
  const pageIds = pageRows.map(row => row.id)
  const beats = await Promise.all(pageRows.map(row => shapeBeat(row)))

  const deliveredIds = [...seen, ...pageIds]
  const hasMore =
    deliveredIds.length <= FEED_CURSOR_MAX_IDS &&
    (await hasEligibleCandidate({
      userId,
      mode: 'fallback',
      excludeBeatIds: deliveredIds,
      limit: 1,
    }))
  return {
    beats,
    nextCursor: hasMore ? encodeCursor(deliveredIds) : null,
    coldStart,
    caughtUp: true,
  }
}
