import { prisma } from '../prisma.ts'
import { BUCKET_ARTWORK, BUCKET_AUDIO, deleteObject, keyBelongsTo } from '../storage.ts'
import { importFilesReferencedByBeat } from './imports.ts'

async function safeDelete(bucket: string, key: string): Promise<void> {
  try {
    await deleteObject({ bucket, key })
  } catch {
    // Missing objects are fine; cleanup is idempotent.
  }
}

/**
 * Deletes unpublished import files after 24 hours. A file referenced by any
 * Beat is never deleted, even if the import row lost its beatId link.
 */
export async function cleanupExpiredYouTubeImports(
  now = new Date(),
): Promise<{ expired: number; skippedReferenced: number }> {
  const rows = await prisma.youTubeImport.findMany({
    where: {
      beatId: null,
      status: { not: 'EXPIRED' },
      expiresAt: { lte: now },
    },
    orderBy: { expiresAt: 'asc' },
    take: 100,
  })
  let expired = 0
  let skippedReferenced = 0
  for (const row of rows) {
    const referenced = await importFilesReferencedByBeat({
      audioKey: row.audioKey,
      artKey: row.artKey,
      sourceKey: row.sourceKey,
    })
    if (referenced) {
      skippedReferenced++
      continue
    }
    if (row.audioKey && keyBelongsTo(row.audioKey, 'audio', row.producerId)) {
      await safeDelete(BUCKET_AUDIO, row.audioKey)
    }
    if (row.sourceKey && keyBelongsTo(row.sourceKey, 'imports', row.producerId)) {
      await safeDelete(BUCKET_AUDIO, row.sourceKey)
    }
    if (row.artKey && keyBelongsTo(row.artKey, 'artwork', row.producerId)) {
      await safeDelete(BUCKET_ARTWORK, row.artKey)
    }
    await prisma.youTubeImport.update({
      where: { id: row.id },
      data: { status: 'EXPIRED', errorCode: null, errorMessage: null },
    })
    expired++
  }
  return { expired, skippedReferenced }
}
