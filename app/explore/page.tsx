import { getBeatsPage } from '@/lib/beats'
import { auth } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { EXPLORE_PAGE_SIZE } from '@/lib/explore'
import { prisma } from '@/lib/prisma'
import { publicBeatWhere } from '@/lib/beat-visibility'
import { scoreWeek } from '@/lib/leaderboard/score'
import { weekStartFor } from '@/lib/leaderboard/week'
import { GuestExplore, type GuestLeaderRow } from '@/components/app/guest-explore'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Explore beats',
  description: 'Discover and preview beats on PROD4ME — no account needed.',
}

/** Public, read-only entry point for guests: browse + play the feed and see
 *  the leaderboard. Every mutation funnels to the sign-up prompt (the APIs
 *  already 401 for unauthenticated callers). */
export default async function ExplorePage() {
  const session = await auth()
  // Signed-in users use the main tracked feed; Explore is the guest entry point.
  if (session?.user?.id) redirect('/')
  const { beats, total } = await getBeatsPage(0, EXPLORE_PAGE_SIZE)

  // live-week leaderboard, guest-safe shape (no personal data)
  let leaderboard: GuestLeaderRow[] = []
  try {
    const excludeDev = process.env.NODE_ENV === 'production'
    const score = await scoreWeek(weekStartFor(new Date()), { excludeDev })
    const top = score.beats.slice(0, 10)
    const rows = top.length
      ? await prisma.beat.findMany({
          where: { id: { in: top.map(entry => entry.beatId) }, ...publicBeatWhere },
          select: { id: true, title: true, producer: { select: { username: true } } },
        })
      : []
    leaderboard = top
      .map((entry, index) => {
        const row = rows.find(r => r.id === entry.beatId)
        if (!row) return null
        return {
          rank: index + 1,
          title: row.title,
          producer: row.producer.username,
          score: Math.round(entry.score),
          likes: entry.breakdown.likes,
          comments: entry.breakdown.comments,
          shares: entry.breakdown.shares,
          saves: entry.breakdown.saves,
          streams: entry.breakdown.streams,
        }
      })
      .filter((row): row is GuestLeaderRow => row !== null)
  } catch {
    // leaderboard is best-effort for guests
  }

  return (
    <GuestExplore
      beats={beats}
      totalBeats={total}
      leaderboard={leaderboard}
      signedIn={Boolean(session?.user?.id)}
    />
  )
}
