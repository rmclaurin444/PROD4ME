import { Prisma } from '@prisma/client'

/**
 * The one rule for "anyone may see, play or buy this beat": public, not
 * removed by an admin, and not owned by a suspended producer. Use it for every
 * discovery and purchase query instead of filtering on `visibility` alone.
 */
export const publicBeatWhere = {
  visibility: 'PUBLIC' as const,
  removedAt: null,
  producer: { suspendedAt: null },
} satisfies Prisma.BeatWhereInput

/** The same rule for raw SQL, where the "Beat" table is aliased as `b`.
 *  The suspended check is a NOT IN subquery rather than NOT EXISTS so the
 *  planner keeps the pgvector HNSW index scan for ordered ANN queries. */
export const publicBeatSql = Prisma.sql`(
  b."visibility" = 'PUBLIC'
  AND b."removedAt" IS NULL
  AND b."producerId" NOT IN (
    SELECT bp.id FROM "User" bp WHERE bp."suspendedAt" IS NOT NULL
  )
)`
