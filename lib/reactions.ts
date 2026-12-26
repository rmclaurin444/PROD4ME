import { prisma } from './prisma.ts'

export type ReactionState = {
  liked: string[]
  saved: string[]
  likeCounts: Record<string, number>
  saveCounts: Record<string, number>
}

/**
 * The viewer's persisted like/save state for one bounded set of beats.
 * Never loads the user's whole history — callers pass the beats they are
 * about to return (home page, /api/feed, etc.).
 */
export async function getReactionState(
  userId: string,
  beatIds: string[],
): Promise<ReactionState> {
  const ids = Array.from(new Set(beatIds.filter(id => /^[a-z0-9]+$/i.test(id))))
  if (ids.length === 0) return { liked: [], saved: [], likeCounts: {}, saveCounts: {} }

  const events = await prisma.engagementEvent.findMany({
    where: {
      userId,
      beatId: { in: ids },
      type: { in: ['LIKE', 'SAVE'] },
    },
    select: {
      beatId: true,
      type: true,
      beat: { select: { likes: true, saves: true } },
    },
    distinct: ['beatId', 'type'],
  })

  const liked: string[] = []
  const saved: string[] = []
  const likeCounts: Record<string, number> = {}
  const saveCounts: Record<string, number> = {}
  for (const event of events) {
    if (event.type === 'LIKE') {
      liked.push(event.beatId)
      likeCounts[event.beatId] = event.beat.likes
    } else if (event.type === 'SAVE') {
      saved.push(event.beatId)
      saveCounts[event.beatId] = event.beat.saves
    }
  }
  return { liked, saved, likeCounts, saveCounts }
}
