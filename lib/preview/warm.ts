import { prisma } from '../prisma.ts'
import { ensurePreviewVariant, PreviewUnavailableError } from './variants.ts'

const STALE_PROCESSING_MS = 10 * 60 * 1000
const FAILED_RETRY_MS = 60 * 60 * 1000
const MAX_ATTEMPTS = 3

/**
 * Queue a missing variant slot for background rendering. Never renders in the
 * caller's request; playback keeps serving cached slot 0 until the worker
 * finishes this slot.
 */
export async function enqueuePreviewWarmJob(options: {
  beatId: string
  slot: number
}): Promise<void> {
  const { beatId, slot } = options
  if (slot <= 0) return
  try {
    const existing = await prisma.previewWarmJob.findUnique({
      where: { beatId_slot: { beatId, slot } },
    })
    if (!existing) {
      await prisma.previewWarmJob.create({ data: { beatId, slot } })
      return
    }
    if (
      existing.status === 'FAILED' &&
      Date.now() - existing.updatedAt.getTime() > FAILED_RETRY_MS
    ) {
      await prisma.previewWarmJob.update({
        where: { id: existing.id },
        data: { status: 'PENDING', attempts: 0, error: null },
      })
    }
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code !== 'P2002') console.warn('Could not enqueue preview warm job:', error)
  }
}

/**
 * Cron/worker entry point for cold-slot warming. Claims up to `limit` jobs and
 * processes them at concurrency 2 (bounded so playback stays responsive).
 */
export async function processPreviewWarmJobs(
  options: { limit?: number; concurrency?: number } = {}
): Promise<{ warmed: number; failed: number }> {
  const limit = Math.max(1, Math.min(50, options.limit ?? 10))
  const concurrency = Math.max(1, Math.min(2, options.concurrency ?? 2))
  const now = new Date()
  const staleBefore = new Date(now.getTime() - STALE_PROCESSING_MS)

  const candidates = await prisma.previewWarmJob.findMany({
    where: {
      OR: [
        { status: 'PENDING' },
        { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
      ],
    },
    orderBy: [{ updatedAt: 'asc' }],
    take: limit,
  })

  const claimed: typeof candidates = []
  for (const job of candidates) {
    const res = await prisma.previewWarmJob.updateMany({
      where: {
        id: job.id,
        OR: [
          { status: 'PENDING' },
          { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
        ],
      },
      data: { status: 'PROCESSING', updatedAt: new Date() },
    })
    if (res.count === 1) claimed.push(job)
  }

  let warmed = 0
  let failed = 0
  let next = 0
  const worker = async () => {
    while (true) {
      const index = next++
      const job = claimed[index]
      if (!job) return
      try {
        const beat = await prisma.beat.findUnique({
          where: { id: job.beatId },
          select: { id: true, producerId: true, previewKey: true, previewStatus: true },
        })
        if (!beat || beat.previewStatus !== 'READY' || !beat.previewKey) {
          throw new PreviewUnavailableError('Preview not ready', 503)
        }
        await ensurePreviewVariant({ beat, slot: job.slot })
        await prisma.previewWarmJob.delete({ where: { id: job.id } })
        warmed++
      } catch (error) {
        failed++
        const attempts = job.attempts + 1
        const message = error instanceof Error ? error.message.slice(0, 500) : 'Variant warm failed'
        await prisma.previewWarmJob
          .update({
            where: { id: job.id },
            data: {
              status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
              attempts,
              error: message,
              updatedAt: new Date(),
            },
          })
          .catch(() => {})
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, claimed.length) }, () => worker())
  )

  return { warmed, failed }
}
