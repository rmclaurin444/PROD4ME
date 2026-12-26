import { prisma } from '@/lib/prisma'
import type { NormalizedGenre } from './genres.ts'
export {
  MAX_GENRES,
  MAX_GENRE_LENGTH,
  normalizeGenres,
  slugifyGenre,
  type NormalizedGenre,
} from './genres.ts'
/**
 * Genre database helpers shared by signup and profile editing. Pure validation
 * and constants live in lib/genres.ts so client bundles never import Prisma.
 */
/**
 * Fetch-or-create GENRE Tag rows. Uses createMany-style upserts in one
 * transaction so two users coining the same genre share one row.
 */
export async function getOrCreateGenreTags(genres: NormalizedGenre[]) {
  if (genres.length === 0) return []

  return prisma.$transaction(
    genres.map(genre =>
      prisma.tag.upsert({
        where: { slug: genre.slug },
        update: {},
        create: { name: genre.name, slug: genre.slug, type: 'GENRE' },
      }),
    ),
  )
}

/** Bumps the "how many users picked this" counter by one per user picking it. */
export function incrementGenreInterestCounts(tagIds: string[]) {
  if (tagIds.length === 0) return Promise.resolve()
  return prisma.tag.updateMany({
    where: { id: { in: tagIds } },
    data: { interestCount: { increment: 1 } },
  })
}
