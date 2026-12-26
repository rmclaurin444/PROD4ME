import { Prisma } from '@prisma/client'
import { prisma } from '../prisma.ts'
import {
  DECAY_HALF_LIFE_DAYS,
  EVENT_WINDOW_DAYS,
  EVENT_WEIGHTS,
  type EventTypeName,
} from './constants.ts'

const DAY_MS = 24 * 60 * 60 * 1000

const POSITIVE_EVENT_TYPES = (Object.keys(EVENT_WEIGHTS) as EventTypeName[]).filter(
  type => (EVENT_WEIGHTS[type] ?? 0) > 0,
)

function safeIds(ids: string[]): string[] {
  return Array.from(new Set(ids.filter(id => /^[a-z0-9]+$/i.test(id))))
}

function idList(ids: string[]) {
  return Prisma.join(safeIds(ids).map(id => Prisma.sql`${id}`))
}

export type FeedStatsContext = {
  /** beatId -> distinct positive-weight engagers (own producer excluded) */
  popularity: Record<string, number>
  /** beatId -> total engagement event rows */
  impressions: Record<string, number>
  /** producerId -> total engagement event rows across their catalog */
  producerEvents: Record<string, number>
  /** true when the numbers came from the scheduled BeatStats table */
  fromStatsTable: boolean
}

export async function isBeatStatsReady(): Promise<boolean> {
  const marker = await prisma.feedStatsRefresh.findUnique({ where: { id: 1 } })
  return Boolean(marker)
}

/**
 * Recompute the per-beat aggregate table in one atomic upsert statement.
 * Popularity follows positiveEngagerCounts (distinct users with positive
 * weight events in the window, excluding the beat's own producer).
 */
export async function refreshBeatStats(now: Date = new Date()): Promise<{ beats: number }> {
  const windowStart = new Date(now.getTime() - EVENT_WINDOW_DAYS * DAY_MS)

  const positiveTypes = Prisma.join(
    POSITIVE_EVENT_TYPES.map(type => Prisma.sql`${type}`),
  )

  await prisma.$transaction(async tx => {
    await tx.$executeRaw`
      INSERT INTO "BeatStats" ("beatId", "popularity", "impressions", "producerEvents", "randomKey", "updatedAt")
      SELECT
        b.id,
        COALESCE(pop.n, 0)::int,
        COALESCE(imp.n, 0)::int,
        COALESCE(prod.n, 0)::int,
        random(),
        ${now}
      FROM "Beat" b
      LEFT JOIN (
        SELECT e."beatId" AS beat_id, COUNT(DISTINCT e."userId")::int AS n
        FROM "EngagementEvent" e
        JOIN "Beat" b2 ON b2.id = e."beatId"
        WHERE e."createdAt" >= ${windowStart}
          AND e."type"::text IN (${positiveTypes})
          AND b2."producerId" <> e."userId"
        GROUP BY e."beatId"
      ) pop ON pop.beat_id = b.id
      LEFT JOIN (
        SELECT e."beatId" AS beat_id, COUNT(*)::int AS n
        FROM "EngagementEvent" e
        GROUP BY e."beatId"
      ) imp ON imp.beat_id = b.id
      LEFT JOIN (
        SELECT b3."producerId" AS producer_id, COUNT(*)::int AS n
        FROM "EngagementEvent" e
        JOIN "Beat" b3 ON b3.id = e."beatId"
        GROUP BY b3."producerId"
      ) prod ON prod.producer_id = b."producerId"
      ON CONFLICT ("beatId") DO UPDATE SET
        "popularity" = EXCLUDED."popularity",
        "impressions" = EXCLUDED."impressions",
        "producerEvents" = EXCLUDED."producerEvents",
        "randomKey" = EXCLUDED."randomKey",
        "updatedAt" = EXCLUDED."updatedAt"
    `
    await tx.$executeRaw`
      INSERT INTO "FeedStatsRefresh" ("id", "refreshedAt")
      VALUES (1, ${now})
      ON CONFLICT ("id") DO UPDATE SET "refreshedAt" = EXCLUDED."refreshedAt"
    `
  }, { timeout: 60_000 })

  const count = await prisma.beatStats.count()
  return { beats: count }
}

/**
 * Bounded stats lookup for a candidate set (<= ~500 beats). Uses BeatStats
 * when the worker has run; before the first refresh falls back to live
 * aggregates scoped to just these ids so the numbers stay correct.
 */
export async function getFeedStatsForBeats(beatIds: string[]): Promise<FeedStatsContext> {
  const ids = safeIds(beatIds)
  const empty: FeedStatsContext = {
    popularity: {},
    impressions: {},
    producerEvents: {},
    fromStatsTable: false,
  }
  if (ids.length === 0) return empty

  const ready = await isBeatStatsReady()
  if (ready) {
    const rows = await prisma.$queryRaw<
      Array<{
        beatId: string
        producerId: string
        popularity: number
        impressions: number
        producerEvents: number
      }>
    >`
      SELECT b.id AS "beatId",
             b."producerId" AS "producerId",
             s."popularity"::int AS popularity,
             s."impressions"::int AS impressions,
             s."producerEvents"::int AS "producerEvents"
      FROM "Beat" b
      LEFT JOIN "BeatStats" s ON s."beatId" = b.id
      WHERE b.id IN (${idList(ids)})
    `
    const popularity: Record<string, number> = {}
    const impressions: Record<string, number> = {}
    const producerEvents: Record<string, number> = {}
    for (const row of rows) {
      popularity[row.beatId] = Number(row.popularity ?? 0)
      impressions[row.beatId] = Number(row.impressions ?? 0)
      producerEvents[row.producerId] = Number(row.producerEvents ?? 0)
    }
    return { popularity, impressions, producerEvents, fromStatsTable: true }
  }

  // Pre-refresh / brand-new environment: compute live numbers only for the
  // bounded candidate ids. This never queries the full catalog.
  const windowStart = new Date(Date.now() - EVENT_WINDOW_DAYS * DAY_MS)
  const positiveTypes = Prisma.join(POSITIVE_EVENT_TYPES.map(type => Prisma.sql`${type}`))

  const [beatRows, popRows, impRows] = await Promise.all([
    prisma.beat.findMany({
      where: { id: { in: ids } },
      select: { id: true, producerId: true },
    }),
    prisma.$queryRaw<Array<{ beatId: string; n: number }>>`
      SELECT e."beatId" AS "beatId", COUNT(DISTINCT e."userId")::int AS n
      FROM "EngagementEvent" e
      JOIN "Beat" b ON b.id = e."beatId"
      WHERE e."beatId" IN (${idList(ids)})
        AND e."createdAt" >= ${windowStart}
        AND e."type"::text IN (${positiveTypes})
        AND b."producerId" <> e."userId"
      GROUP BY e."beatId"
    `,
    prisma.$queryRaw<Array<{ beatId: string; n: number }>>`
      SELECT e."beatId" AS "beatId", COUNT(*)::int AS n
      FROM "EngagementEvent" e
      WHERE e."beatId" IN (${idList(ids)})
      GROUP BY e."beatId"
    `,
  ])

  const popularity: Record<string, number> = {}
  const impressions: Record<string, number> = {}
  const producerEvents: Record<string, number> = {}
  for (const row of popRows) popularity[row.beatId] = Number(row.n)
  for (const row of impRows) impressions[row.beatId] = Number(row.n)

  const producerIds = Array.from(new Set(beatRows.map(row => row.producerId)))
  if (producerIds.length > 0) {
    const prodRows = await prisma.$queryRaw<Array<{ producerId: string; n: number }>>`
      SELECT b."producerId" AS "producerId", COUNT(*)::int AS n
      FROM "EngagementEvent" e
      JOIN "Beat" b ON b.id = e."beatId"
      WHERE b."producerId" IN (${idList(producerIds)})
      GROUP BY b."producerId"
    `
    for (const row of prodRows) producerEvents[row.producerId] = Number(row.n)
  }

  return { popularity, impressions, producerEvents, fromStatsTable: false }
}

export async function getBeatPopularity(beatIds: string[]): Promise<Record<string, number>> {
  return (await getFeedStatsForBeats(beatIds)).popularity
}

/** Producer affinity aggregates, grouped in SQL so a heavy event history
 *  never returns thousands of rows to feed scoring. */
export async function producerAffinitiesForCandidates(
  userId: string,
  beatIds: string[],
): Promise<Record<string, number>> {
  const ids = safeIds(beatIds)
  if (ids.length === 0) return {}
  const windowStart = new Date(Date.now() - EVENT_WINDOW_DAYS * DAY_MS)
  const weightCases = Prisma.join(
    Object.entries(EVENT_WEIGHTS).map(
      ([type, weight]) => Prisma.sql`WHEN ${type} THEN ${weight}::float8`,
    ),
    ' ',
  )
  const rows = await prisma.$queryRaw<Array<{ producerId: string; affinity: number | null }>>`
    SELECT b."producerId" AS "producerId",
           SUM(
             (CASE e."type"::text ${weightCases} ELSE 0 END) *
             power(0.5::float8, GREATEST(EXTRACT(EPOCH FROM (${new Date()}::timestamp - e."createdAt")) / 86400.0, 0) / ${DECAY_HALF_LIFE_DAYS}::float8)
           ) AS affinity
    FROM "EngagementEvent" e
    JOIN "Beat" b ON b.id = e."beatId"
    WHERE e."userId" = ${userId}
      AND e."createdAt" >= ${windowStart}
      AND b."producerId" IN (
        SELECT b2."producerId" FROM "Beat" b2 WHERE b2.id IN (${idList(ids)})
      )
    GROUP BY b."producerId"
  `
  const out: Record<string, number> = {}
  for (const row of rows) {
    if (row.affinity !== null && Number.isFinite(Number(row.affinity))) {
      out[row.producerId] = Number(row.affinity)
    }
  }
  return out
}
