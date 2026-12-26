import { NextResponse } from 'next/server'
import { refreshLiveLeaderboard } from '@/lib/leaderboard/live'

export const dynamic = 'force-dynamic'

/**
 * Live leaderboard recompute job (every 10-15 minutes). Protected with
 * `Authorization: Bearer ${CRON_SECRET}`. Replaces the current week's rows
 * atomically so Explore and /api/leaderboard never recompute on request.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await refreshLiveLeaderboard()
    return NextResponse.json({
      weekStart: result.weekStart.toISOString(),
      beats: result.beats,
      producers: result.producers,
    })
  } catch (error) {
    console.error('Live leaderboard cron error:', error)
    return NextResponse.json({ error: 'Cron job failed' }, { status: 500 })
  }
}
