import type { LeaderboardBreakdown, WeekScore } from './score.ts'
import { scoreWeek } from './score.ts'
import { weekStartFor } from './week.ts'
import { prisma } from '../prisma.ts'

export type LiveLeaderboardRow = {
  rank: number
  score: number
  breakdown: LeaderboardBreakdown
  beatId: string | null
  producerId: string | null
}

/**
 * Computes the current week's complete board and replaces the live table in
 * one transaction. Readers see the old board until the new one commits.
 */
export async function refreshLiveLeaderboard(
  now: Date = new Date(),
  opts: { excludeDev?: boolean } = {},
): Promise<{ weekStart: Date; beats: number; producers: number }> {
  const weekStart = weekStartFor(now)
  const excludeDev = opts.excludeDev ?? process.env.NODE_ENV === 'production'
  const scored: WeekScore = await scoreWeek(weekStart, { excludeDev })

  const rows = [
    ...scored.beats.map((entry, index) => ({
      weekStart,
      kind: 'BEAT',
      rank: index + 1,
      beatId: entry.beatId,
      producerId: entry.producerId,
      score: entry.score,
      breakdown: entry.breakdown,
    })),
    ...scored.producers.map((entry, index) => ({
      weekStart,
      kind: 'PRODUCER',
      rank: index + 1,
      beatId: null,
      producerId: entry.producerId,
      score: entry.score,
      breakdown: entry.breakdown,
    })),
  ]

  const chunkSize = 2000
  await prisma.$transaction(
    async tx => {
      // The live table holds only the current week. Deleting all rows and
      // inserting the fresh board in one transaction keeps readers on a
      // complete old or new board, never a partial one.
      await tx.liveLeaderboardEntry.deleteMany({})
      for (let i = 0; i < rows.length; i += chunkSize) {
        await tx.liveLeaderboardEntry.createMany({ data: rows.slice(i, i + chunkSize) })
      }
    },
    { timeout: 60_000 },
  )

  return {
    weekStart,
    beats: scored.beats.length,
    producers: scored.producers.length,
  }
}

export async function hasCurrentWeekLeaderboard(now: Date = new Date()): Promise<boolean> {
  const weekStart = weekStartFor(now)
  const row = await prisma.liveLeaderboardEntry.findFirst({
    where: { weekStart },
    select: { id: true },
  })
  return row !== null
}

export async function getLiveLeaderboard(
  weekStart: Date,
  kind: 'BEAT' | 'PRODUCER',
  take = 50,
): Promise<LiveLeaderboardRow[]> {
  const rows = await prisma.liveLeaderboardEntry.findMany({
    where: { weekStart, kind },
    orderBy: { rank: 'asc' },
    take,
    select: { rank: true, score: true, breakdown: true, beatId: true, producerId: true },
  })
  return rows.map(row => ({
    rank: row.rank,
    score: row.score,
    breakdown: row.breakdown as LeaderboardBreakdown,
    beatId: row.beatId,
    producerId: row.producerId,
  }))
}

export async function getLiveLeaderboardMine(
  weekStart: Date,
  kind: 'BEAT' | 'PRODUCER',
  producerId: string,
): Promise<LiveLeaderboardRow | null> {
  const row = await prisma.liveLeaderboardEntry.findFirst({
    where: { weekStart, kind, producerId },
    orderBy: { rank: 'asc' },
    select: { rank: true, score: true, breakdown: true, beatId: true, producerId: true },
  })
  if (!row) return null
  return {
    rank: row.rank,
    score: row.score,
    breakdown: row.breakdown as LeaderboardBreakdown,
    beatId: row.beatId,
    producerId: row.producerId,
  }
}
