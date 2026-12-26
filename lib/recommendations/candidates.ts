import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import { publicBeatSql } from '../beat-visibility.ts'
import {
  FEED_CANDIDATE_LIMIT,
  SEEN_EXCLUSION_DAYS,
  VECTOR_DIM,
} from './constants.ts'
import { buildMultiHot, vectorToString } from './vectors.ts'
import { createRng, randomSeed } from './random.ts'
import { isBeatStatsReady } from './stats.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_CANDIDATES = Math.min(FEED_CANDIDATE_LIMIT, 500)

export type CandidateMode = 'personalized' | 'cold' | 'tag' | 'explore' | 'fallback'

export type FeedCandidate = {
  beatId: string
  producerId: string
  createdAt: Date
  similarity: number
}

export type CandidateRequest = {
  userId: string
  mode: CandidateMode
  /** Set for tag mode. */
  tagId?: string | null
  /** In tag mode: whether the viewer is below the cold-start threshold. */
  cold?: boolean
  excludeBeatIds?: string[]
  limit?: number
  seed?: number
}

/** Top `limit` strict-eligible beats nearest to a taste/interest vector. */
async function vectorSourceIds(
  vector: string,
  baseFilter: Prisma.Sql,
  limit: number,
): Promise<string[]> {
  const rows = await prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL hnsw.iterative_scan = 'strict_order'`)
    await tx.$executeRawUnsafe(`SET LOCAL hnsw.max_scan_tuples = 1000000`)
    return tx.$queryRaw<Array<{ id: string }>>`
      SELECT b.id
      FROM "Beat" b
      WHERE b."tagVector" IS NOT NULL
        AND ${baseFilter}
      ORDER BY b."tagVector" <=> ${vector}::vector ASC
      LIMIT ${limit}`
  })
  return rows.map(row => row.id)
}

async function popularSourceIds(baseFilter: Prisma.Sql, limit: number): Promise<string[]> {
  // Before the worker has filled BeatStats there is no meaningful popularity
  // order; newest/random/vector sources still fill the bounded pool.
  if (!(await isBeatStatsReady())) return []
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT s."beatId" AS id
    FROM "BeatStats" s
    JOIN LATERAL (
      SELECT b.id FROM "Beat" b
      WHERE b.id = s."beatId"
        AND ${baseFilter}
      LIMIT 1
    ) b ON true
    ORDER BY s."popularity" DESC
    LIMIT ${limit}`
  return rows.map(row => row.id)
}

async function newestSourceIds(baseFilter: Prisma.Sql, limit: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT b.id
    FROM "Beat" b
    WHERE ${baseFilter}
    ORDER BY b."createdAt" DESC, b.id DESC
    LIMIT ${limit}`
  return rows.map(row => row.id)
}

/**
 * Indexed random-key walk: start at a seed-derived key and wrap around once.
 * Uses BeatStats.randomKey index; never loads all beat ids.
 */
async function randomSourceIds(
  baseFilter: Prisma.Sql,
  limit: number,
  rng: () => number,
): Promise<string[]> {
  const threshold = rng()
  const query = (wrap: Prisma.Sql, count: number) => prisma.$queryRaw<Array<{ id: string }>>`
    SELECT s."beatId" AS id
    FROM "BeatStats" s
    JOIN LATERAL (
      SELECT b.id FROM "Beat" b
      WHERE b.id = s."beatId"
        AND ${baseFilter}
      LIMIT 1
    ) b ON true
    WHERE ${wrap}
    ORDER BY s."randomKey" ASC
    LIMIT ${count}`

  const rows = await query(
    Prisma.sql`s."randomKey" >= ${threshold}`,
    limit,
  )
  if (rows.length >= limit) return rows.map(row => row.id)

  const second = await query(
    Prisma.sql`s."randomKey" < ${threshold}`,
    Math.max(0, limit - rows.length),
  )
  return [...rows, ...second].map(row => row.id)
}

async function tasteVectorText(userId: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${userId}`
  return rows[0]?.v ?? null
}

async function interestVectorText(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { interests: { select: { vectorIndex: true } } },
  })
  const vector = buildMultiHot((user?.interests ?? []).map(tag => tag.vectorIndex))
  return vector === null ? null : vectorToString(vector)
}

function nonZeroSlotsFromText(text: string | null): number[] {
  if (!text) return []
  const values = text.replace('[', '').replace(']', '').split(',').map(Number)
  const slots: number[] = []
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] ?? 0) > 1e-9) slots.push(i)
  }
  return slots
}

function safeIds(ids: string[] | undefined): string[] {
  return Array.from(new Set((ids ?? []).filter(id => /^[a-z0-9]+$/i.test(id))))
}

function filterSql(req: CandidateRequest, opts: { zeroAffinitySlots?: number[] } = {}): Prisma.Sql {
  const excluded = safeIds(req.excludeBeatIds)
  const since = new Date(Date.now() - SEEN_EXCLUSION_DAYS * DAY_MS)
  const fallback = req.mode === 'fallback'

  const parts: Prisma.Sql[] = [
    publicBeatSql,
    Prisma.sql`b."producerId" <> ${req.userId}`,
    Prisma.sql`NOT b."exclusiveSold"`,
  ]
  if (req.mode === 'explore') {
    parts.push(Prisma.sql`b."tagVector" IS NOT NULL`)
  }

  if (excluded.length > 0) {
    parts.push(
      Prisma.sql`b.id NOT IN (${Prisma.join(excluded.map(id => Prisma.sql`${id}`))})`,
    )
  }

  if (fallback) {
    parts.push(Prisma.sql`b.id NOT IN (
      SELECT e."beatId" FROM "EngagementEvent" e
      WHERE e."userId" = ${req.userId}
        AND e."type"::text = 'NOT_INTERESTED'
    )`)
  } else {
    parts.push(Prisma.sql`b.id NOT IN (
      SELECT e."beatId" FROM "EngagementEvent" e
      WHERE e."userId" = ${req.userId}
        AND (e."createdAt" >= ${since} OR e."type"::text = 'NOT_INTERESTED')
    )`)
  }

  if (req.tagId) {
    parts.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "_BeatToTag" j
      WHERE j."A" = b.id AND j."B" = ${req.tagId}
    )`)
  }

  if (opts.zeroAffinitySlots && opts.zeroAffinitySlots.length > 0) {
    const slots = opts.zeroAffinitySlots
      .filter(slot => Number.isInteger(slot) && slot >= 0 && slot < VECTOR_DIM)
      .join(',')
    if (slots.length > 0) {
      parts.push(Prisma.sql`NOT EXISTS (
        SELECT 1 FROM "_BeatToTag" j
        JOIN "Tag" t ON t.id = j."B"
        WHERE j."A" = b.id AND t."vectorIndex" IN (${Prisma.raw(slots)})
      )`)
    }
  }

  return Prisma.join(parts, ' AND ')
}

export async function hasEligibleCandidate(req: CandidateRequest): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ one: number }>>`
    SELECT 1 AS one
    FROM "Beat" b
    WHERE ${filterSql(req)}
    LIMIT 1`
  return rows.length > 0
}

/**
 * The single candidate-selection entry point for every feed mode. Returns a
 * bounded set (never more than 500, normally 400) assembled from at most four
 * internal sources: nearest to the taste/interest vector, popular, newest,
 * and indexed random.
 */
export async function selectFeedCandidates(req: CandidateRequest): Promise<FeedCandidate[]> {
  const limit = Math.min(
    Math.max(Math.trunc(req.limit ?? FEED_CANDIDATE_LIMIT), 1),
    MAX_CANDIDATES,
  )
  const rng = createRng(req.seed ?? randomSeed())

  let vector: string | null = null
  let zeroAffinitySlots: number[] | undefined

  if (req.mode === 'personalized') {
    vector = await tasteVectorText(req.userId)
  } else if (req.mode === 'cold') {
    vector = await interestVectorText(req.userId)
  } else if (req.mode === 'tag') {
    vector = req.cold ? await interestVectorText(req.userId) : await tasteVectorText(req.userId)
  } else if (req.mode === 'explore') {
    zeroAffinitySlots = nonZeroSlotsFromText(await tasteVectorText(req.userId))
  }

  const baseFilter = filterSql(req, { zeroAffinitySlots })

  let lists: string[][]
  if (req.mode === 'explore') {
    lists = [await randomSourceIds(baseFilter, limit, rng)]
  } else if (req.mode === 'fallback') {
    lists = await Promise.all([
      popularSourceIds(baseFilter, limit),
      newestSourceIds(baseFilter, limit),
      randomSourceIds(baseFilter, limit, rng),
    ])
  } else {
    const [nearest, popular, newest, random] = await Promise.all([
      vector
        ? vectorSourceIds(vector, baseFilter, limit)
        : Promise.resolve([] as string[]),
      popularSourceIds(baseFilter, limit),
      newestSourceIds(baseFilter, limit),
      randomSourceIds(baseFilter, limit, rng),
    ])
    lists = [nearest, popular, newest, random]
  }

  // Round-robin merge keeps a bounded mixture of every source.
  const merged: string[] = []
  const seen = new Set<string>()
  let cursor = 0
  while (merged.length < limit) {
    let advanced = false
    for (const list of lists) {
      const id = list[cursor]
      if (!id) continue
      advanced = true
      if (!seen.has(id)) {
        seen.add(id)
        merged.push(id)
        if (merged.length >= limit) break
      }
    }
    if (!advanced) break
    cursor += 1
  }

  if (merged.length === 0) return []

  const simClause =
    vector && req.mode !== 'fallback' && req.mode !== 'explore'
      ? Prisma.sql`CASE WHEN b."tagVector" IS NULL THEN 0 ELSE 1 - (b."tagVector" <=> ${vector}::vector) END`
      : Prisma.sql`0::float8`

  const rows = await prisma.$queryRaw<
    Array<{ id: string; producerId: string; createdAt: Date; sim: number }>
  >`
    SELECT b.id,
           b."producerId" AS "producerId",
           b."createdAt" AS "createdAt",
           ${simClause} AS sim
    FROM "Beat" b
    WHERE b.id IN (${Prisma.join(merged.map(id => Prisma.sql`${id}`))})`

  const byId = new Map(rows.map(row => [row.id, row]))
  const candidates: FeedCandidate[] = []
  for (const id of merged) {
    const row = byId.get(id)
    if (!row) continue
    candidates.push({
      beatId: row.id,
      producerId: row.producerId,
      createdAt: new Date(row.createdAt),
      similarity: Number(row.sim ?? 0),
    })
  }
  return candidates
}
