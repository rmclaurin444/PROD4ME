import { prisma } from '../prisma.ts'
import { rebuildBeatVector, rebuildUserVector } from './vectors.ts'

type TagRow = { id: string; name: string; slug: string; type: string; vectorIndex: number | null }

export type MergeTagsResult = {
  source: TagRow
  target: TagRow
  beatsMoved: number
  usersMoved: number
  beatVectorsRebuilt: number
  userVectorsRebuilt: number
}

async function resolveTag(ref: string): Promise<TagRow> {
  const tag =
    (await prisma.tag.findUnique({ where: { id: ref } })) ??
    (await prisma.tag.findUnique({ where: { slug: ref } })) ??
    (await prisma.tag.findUnique({ where: { name: ref } }))
  if (!tag) throw new Error(`Tag not found: ${ref}`)
  return tag
}

/**
 * Merge synonym tag `source` into canonical tag `target`:
 *  - moves beat links (_BeatToTag) and user interests (_UserInterests) onto target
 *  - deletes source (freeing its vectorIndex slot)
 *  - recomputes target useCount / interestCount from the actual relations
 *  - rebuilds tagVector for every affected beat and tasteVector for users with
 *    engagement events on those beats (vectors depend on tag slots)
 */
export async function mergeTags(sourceRef: string, targetRef: string): Promise<MergeTagsResult> {
  const source = await resolveTag(sourceRef)
  const target = await resolveTag(targetRef)
  if (source.id === target.id) {
    throw new Error(`Cannot merge tag into itself: ${sourceRef}`)
  }

  const beatLinks = await prisma.$queryRaw<Array<{ beatId: string }>>`
    SELECT "A" AS "beatId" FROM "_BeatToTag" WHERE "B" = ${source.id}`
  const beatIds = Array.from(new Set(beatLinks.map(row => row.beatId)))

  const interestLinks = await prisma.$queryRaw<Array<{ userId: string }>>`
    SELECT "B" AS "userId" FROM "_UserInterests" WHERE "A" = ${source.id}`
  const interestUserIds = Array.from(new Set(interestLinks.map(row => row.userId)))

  await prisma.$transaction(async tx => {
    await tx.$executeRaw`
      INSERT INTO "_BeatToTag" ("A", "B")
      SELECT "A", ${target.id} FROM "_BeatToTag" WHERE "B" = ${source.id}
      ON CONFLICT DO NOTHING`
    await tx.$executeRaw`DELETE FROM "_BeatToTag" WHERE "B" = ${source.id}`

    await tx.$executeRaw`
      INSERT INTO "_UserInterests" ("A", "B")
      SELECT ${target.id}, "B" FROM "_UserInterests" WHERE "A" = ${source.id}
      ON CONFLICT DO NOTHING`
    await tx.$executeRaw`DELETE FROM "_UserInterests" WHERE "A" = ${source.id}`

    const useCount = await tx.beat.count({ where: { tags: { some: { id: target.id } } } })
    const interestCount = await tx.user.count({ where: { interests: { some: { id: target.id } } } })
    await tx.tag.update({
      where: { id: target.id },
      data: { useCount, interestCount },
    })
    await tx.tag.delete({ where: { id: source.id } })
  })

  // Vectors depend on the beats' tag slots — rebuild after tags moved.
  for (const beatId of beatIds) {
    await rebuildBeatVector(beatId)
  }
  const eventUsers =
    beatIds.length > 0
      ? await prisma.engagementEvent.findMany({
          where: { beatId: { in: beatIds } },
          select: { userId: true },
          distinct: ['userId'],
        })
      : []
  const userVectorIds = Array.from(new Set(eventUsers.map(row => row.userId)))
  for (const userId of userVectorIds) {
    await rebuildUserVector(userId)
  }

  return {
    source,
    target,
    beatsMoved: beatIds.length,
    usersMoved: interestUserIds.length,
    beatVectorsRebuilt: beatIds.length,
    userVectorsRebuilt: userVectorIds.length,
  }
}
