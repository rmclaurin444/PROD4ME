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

/** The same rule for raw SQL, where the "Beat" table is aliased as `b`. */
export const publicBeatSql = Prisma.sql`(
  b."visibility" = 'PUBLIC'
  AND b."removedAt" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "User" bp WHERE bp.id = b."producerId" AND bp."suspendedAt" IS NOT NULL
  )
)`
