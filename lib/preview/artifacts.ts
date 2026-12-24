import { prisma } from '../prisma.ts'
import { BUCKET_AUDIO, deleteObject } from '../storage.ts'

async function deleteObjects(keys: Iterable<string>): Promise<void> {
  await Promise.all(
    Array.from(new Set(keys)).map(key =>
      deleteObject({ bucket: BUCKET_AUDIO, key }).catch(err =>
        console.warn('Playback object delete failed:', key, err)
      )
    )
  )
}

/** Delete cached per-session markers and shared watermark variants for a beat. */
export async function clearBeatPlaybackArtifacts(beatId: string): Promise<void> {
  const [artifacts, variants] = await Promise.all([
    prisma.playbackArtifact.findMany({
      where: { beatId },
      select: { id: true, objectKey: true },
    }),
    prisma.previewVariant.findMany({
      where: { beatId },
      select: { id: true, objectKey: true },
    }),
  ])

  const variantKeys = new Set(variants.map(v => v.objectKey))
  const legacyKeys = artifacts
    .map(a => a.objectKey)
    .filter(key => !variantKeys.has(key))

  await deleteObjects([...variantKeys, ...legacyKeys])
  if (artifacts.length > 0) {
    await prisma.playbackArtifact.deleteMany({ where: { beatId } })
  }
  if (variants.length > 0) {
    await prisma.previewVariant.deleteMany({ where: { beatId } })
  }
}

/**
 * Retention cleanup:
 *  - expired PlaybackArtifact rows (legacy per-session objects deleted, shared
 *    variant objects kept while a PreviewVariant row needs them),
 *  - expired playback sessions (cascade),
 *  - expired PreviewVariant rows whose object is no longer referenced,
 *  - access logs older than 90 days.
 */
export async function cleanupPlaybackData(now = new Date()): Promise<{
  artifactsDeleted: number
  variantsDeleted: number
  sessionsDeleted: number
  accessesDeleted: number
}> {
  const artifactsToDrop = await prisma.playbackArtifact.findMany({
    where: {
      OR: [
        { expiresAt: { lte: now } },
        { session: { expiresAt: { lte: now } } },
      ],
    },
    select: { id: true, objectKey: true },
  })

  const oldKeys = Array.from(new Set(artifactsToDrop.map(a => a.objectKey)))
  const protectedVariants = oldKeys.length
    ? await prisma.previewVariant.findMany({
        where: { objectKey: { in: oldKeys } },
        select: { objectKey: true },
      })
    : []
  const protectedKeys = new Set(protectedVariants.map(v => v.objectKey))
  await deleteObjects(oldKeys.filter(key => !protectedKeys.has(key)))

  if (artifactsToDrop.length > 0) {
    await prisma.playbackArtifact.deleteMany({
      where: { id: { in: artifactsToDrop.map(a => a.id) } },
    })
  }

  const sessions = await prisma.playbackSession.deleteMany({
    where: { expiresAt: { lte: now } },
  })

  // Variant objects are deleted only when expired AND no artifact references
  // the shared object, so active sessions sharing a variant never lose audio.
  const expiredVariants = await prisma.previewVariant.findMany({
    where: { expiresAt: { lte: now } },
    select: { id: true, objectKey: true },
  })
  const expiredKeys = Array.from(new Set(expiredVariants.map(v => v.objectKey)))
  const inUse = expiredKeys.length
    ? await prisma.playbackArtifact.findMany({
        where: { objectKey: { in: expiredKeys } },
        select: { objectKey: true },
        distinct: ['objectKey'],
      })
    : []
  const inUseKeys = new Set(inUse.map(a => a.objectKey))
  const freeVariants = expiredVariants.filter(v => !inUseKeys.has(v.objectKey))
  await deleteObjects(freeVariants.map(v => v.objectKey))
  if (freeVariants.length > 0) {
    await prisma.previewVariant.deleteMany({
      where: { id: { in: freeVariants.map(v => v.id) } },
    })
  }

  const retentionCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
  const accesses = await prisma.playbackAccess.deleteMany({
    where: { createdAt: { lte: retentionCutoff } },
  })

  return {
    artifactsDeleted: artifactsToDrop.length,
    variantsDeleted: freeVariants.length,
    sessionsDeleted: sessions.count,
    accessesDeleted: accesses.count,
  }
}
