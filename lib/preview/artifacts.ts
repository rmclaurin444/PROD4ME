import { prisma } from '../prisma.ts'
import { BUCKET_AUDIO, deleteObject } from '../storage.ts'

/** Delete cached per-session marked renders for a beat (e.g. preview changed). */
export async function clearBeatPlaybackArtifacts(beatId: string): Promise<void> {
  const artifacts = await prisma.playbackArtifact.findMany({
    where: { beatId },
    select: { id: true, objectKey: true },
  })
  await Promise.all(
    artifacts.map(a =>
      deleteObject({ bucket: BUCKET_AUDIO, key: a.objectKey }).catch(err =>
        console.warn('Playback artifact delete failed:', a.objectKey, err)
      )
    )
  )
  if (artifacts.length > 0) {
    await prisma.playbackArtifact.deleteMany({ where: { beatId } })
  }
}

/** Retention cleanup: R2 renders, expired playback sessions, access log >90d. */
export async function cleanupPlaybackData(now = new Date()): Promise<{
  artifactsDeleted: number
  sessionsDeleted: number
  accessesDeleted: number
}> {
  const artifacts = await prisma.playbackArtifact.findMany({
    where: {
      OR: [
        { expiresAt: { lte: now } },
        { session: { expiresAt: { lte: now } } },
      ],
    },
    select: { id: true, objectKey: true },
  })
  await Promise.all(
    artifacts.map(a =>
      deleteObject({ bucket: BUCKET_AUDIO, key: a.objectKey }).catch(err =>
        console.warn('Expired playback artifact delete failed:', a.objectKey, err)
      )
    )
  )
  if (artifacts.length > 0) {
    await prisma.playbackArtifact.deleteMany({ where: { id: { in: artifacts.map(a => a.id) } } })
  }

  const sessions = await prisma.playbackSession.deleteMany({
    where: { expiresAt: { lte: now } },
  })

  const retentionCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000)
  const accesses = await prisma.playbackAccess.deleteMany({
    where: { createdAt: { lte: retentionCutoff } },
  })

  return {
    artifactsDeleted: artifacts.length,
    sessionsDeleted: sessions.count,
    accessesDeleted: accesses.count,
  }
}
