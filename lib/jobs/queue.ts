import { PgBoss } from 'pg-boss'
import { sendAlert } from '../alerts.ts'

/**
 * Postgres-backed job queue (pg-boss). The web app only produces jobs; the
 * separate worker service (worker/index.ts) consumes them and owns schedules.
 */
export const QUEUE_NAMES = {
  tasteRebuild: 'taste-rebuild',
  email: 'email',
  refundRetry: 'refund-retry',
  beatStatsRefresh: 'beat-stats-refresh',
  leaderboardRefresh: 'leaderboard-refresh',
  youtubeImport: 'youtube-import',
  youtubeImportCleanup: 'youtube-import-cleanup',
  deadLetter: 'dead-letter',
} as const

export const REFUND_RETRY_LIMIT = 8
export const TASTE_THROTTLE_SECONDS = 30

export type EmailJob =
  | { type: 'offer'; event: 'NEW' | 'ACCEPTED' | 'COUNTERED' | 'DECLINED'; offerId: string }
  | { type: 'offer-expired'; offerIds: string[] }
  | { type: 'free-claim'; licenseId: string }
  | { type: 'payout-failed'; payoutId: string }
  | { type: 'payment'; paymentId: string }
  | { type: 'exclusive-sold'; offerIds: string[] }

type BossMode = 'producer' | 'worker'

const globalForBoss = globalThis as unknown as {
  prod4meBoss?: Promise<PgBoss>
}

function poolSize(mode: BossMode): number {
  const raw =
    mode === 'worker'
      ? process.env.WORKER_QUEUE_POOL_MAX ?? '4'
      : process.env.JOB_QUEUE_POOL_MAX ?? '2'
  const parsed = Number(raw)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : mode === 'worker' ? 4 : 2
}

export function createBoss(mode: BossMode): PgBoss {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required for the job queue')
  const boss = new PgBoss({
    connectionString,
    schema: process.env.PGBOSS_SCHEMA ?? 'pgboss',
    max: poolSize(mode),
    application_name: `prod4me-${mode}`,
    // The worker owns schedules and supervision; producers only send.
    schedule: mode === 'worker',
    supervise: mode === 'worker',
    migrate: true,
    createSchema: true,
  })
  boss.on('error', error => console.error('pg-boss error:', error))
  return boss
}

export async function ensureQueues(boss: PgBoss): Promise<void> {
  const definitions = [
    // Dead-letter queue first: the email and refund-retry queues reference it.
    {
      name: QUEUE_NAMES.deadLetter,
      options: {
        policy: 'standard' as const,
        retryLimit: 2,
        retryDelay: 60,
        expireInSeconds: 60,
        deleteAfterSeconds: 604800,
      },
    },
    {
      name: QUEUE_NAMES.tasteRebuild,
      options: {
        policy: 'standard' as const,
        retryLimit: 3,
        retryDelay: 30,
        retryBackoff: true,
        expireInSeconds: 120,
        deleteAfterSeconds: 300,
      },
    },
    {
      name: QUEUE_NAMES.email,
      options: {
        policy: 'standard' as const,
        retryLimit: 12,
        retryDelay: 30,
        retryBackoff: true,
        retryDelayMax: 3600,
        expireInSeconds: 120,
        deleteAfterSeconds: 604800,
        deadLetter: QUEUE_NAMES.deadLetter,
      },
    },
    {
      name: QUEUE_NAMES.refundRetry,
      options: {
        policy: 'exclusive' as const,
        retryLimit: REFUND_RETRY_LIMIT,
        retryDelay: 300,
        retryBackoff: true,
        retryDelayMax: 3600,
        expireInSeconds: 120,
        // Keep failed rows so the backlog/alerting queries can see them.
        deleteAfterSeconds: 604800,
        deadLetter: QUEUE_NAMES.deadLetter,
      },
    },
    {
      name: QUEUE_NAMES.beatStatsRefresh,
      options: {
        policy: 'exclusive' as const,
        retryLimit: 2,
        retryDelay: 60,
        expireInSeconds: 900,
        deleteAfterSeconds: 3600,
      },
    },
    {
      name: QUEUE_NAMES.leaderboardRefresh,
      options: {
        policy: 'exclusive' as const,
        retryLimit: 2,
        retryDelay: 60,
        expireInSeconds: 900,
        deleteAfterSeconds: 3600,
      },
    },
    {
      name: QUEUE_NAMES.youtubeImport,
      options: {
        policy: 'standard' as const,
        retryLimit: 1,
        retryDelay: 60,
        expireInSeconds: 1200,
        deleteAfterSeconds: 86400,
      },
    },
    {
      name: QUEUE_NAMES.youtubeImportCleanup,
      options: {
        policy: 'exclusive' as const,
        retryLimit: 2,
        retryDelay: 60,
        expireInSeconds: 600,
        deleteAfterSeconds: 3600,
      },
    },
  ]
  for (const definition of definitions) {
    await boss.createQueue(definition.name, definition.options)
    // createQueue leaves an existing queue unchanged; updateQueue makes changed
    // options (retry limits, backoff, dead-letter, ...) reach deployed schemas.
    const { policy: _policy, ...update } = definition.options
    await boss.updateQueue(definition.name, update)
  }
}

async function getProducerBoss(): Promise<PgBoss> {
  if (!globalForBoss.prod4meBoss) {
    globalForBoss.prod4meBoss = (async () => {
      const boss = createBoss('producer')
      await boss.start()
      await ensureQueues(boss)
      return boss
    })().catch(error => {
      globalForBoss.prod4meBoss = undefined
      throw error
    })
  }
  return globalForBoss.prod4meBoss
}

/** Test/worker shutdown helper: closes the cached producer pool. */
export async function stopProducerBoss(): Promise<void> {
  const pending = globalForBoss.prod4meBoss
  globalForBoss.prod4meBoss = undefined
  if (!pending) return
  try {
    const boss = await pending
    await boss.stop({ graceful: false, close: true })
  } catch {
    // already stopped
  }
}

/**
 * One deduplicated taste-vector rebuild per user per 30-second window.
 * `sendDebounced` keeps the first send for the current window and moves any
 * later send in that window to the next one (at most two queued jobs), so an
 * event arriving after the first job ran is not dropped — it rebuilds in the
 * following window. The short delay is intentional: next-page reads use
 * events directly, while the stored vector catches up via the worker.
 */
export async function enqueueTasteRebuild(userId: string): Promise<void> {
  const boss = await getProducerBoss()
  await boss.sendDebounced(
    QUEUE_NAMES.tasteRebuild,
    { userId },
    { retryLimit: 3, retryDelay: 30, expireInSeconds: 120, deleteAfterSeconds: 300 },
    TASTE_THROTTLE_SECONDS,
    userId,
  )
}

export async function enqueueEmailJob(job: EmailJob): Promise<void> {
  const boss = await getProducerBoss()
  await boss.send(QUEUE_NAMES.email, job)
}

export async function enqueueRefundRetry(paymentId: string): Promise<void> {
  const boss = await getProducerBoss()
  await boss.send(
    QUEUE_NAMES.refundRetry,
    { paymentId },
    {
      singletonKey: paymentId,
      retryLimit: REFUND_RETRY_LIMIT,
      retryDelay: 300,
      retryBackoff: true,
      retryDelayMax: 3600,
      expireInSeconds: 120,
      deleteAfterSeconds: 604800,
    },
  )
}

/** One background import job per selected video. Payload is only the row id. */
export async function enqueueYouTubeImport(importId: string): Promise<void> {
  const boss = await getProducerBoss()
  await boss.send(
    QUEUE_NAMES.youtubeImport,
    { importId },
    {
      retryLimit: 1,
      retryDelay: 60,
      expireInSeconds: 1200,
      deleteAfterSeconds: 86400,
    },
  )
}

/** Queue depth snapshot for operational alerting (job_backlog). */
export async function getJobBacklog(): Promise<
  Array<{ name: string; queued: number; active: number; failed: number }>
> {
  const boss = await getProducerBoss()
  const names = Object.values(QUEUE_NAMES).filter(name => name !== QUEUE_NAMES.deadLetter)
  const out: Array<{ name: string; queued: number; active: number; failed: number }> = []
  for (const name of names) {
    const stats = await boss.getQueueStats(name)
    for (const queue of stats) {
      out.push({
        name: queue.name,
        queued: queue.queuedCount,
        active: queue.activeCount,
        failed: queue.failedCount,
      })
    }
  }
  return out
}

/**
 * Worker-side queue error alerting for terminal job failures. pg-boss marks a
 * job failed once retries are exhausted; callers use this when their own
 * handler knows the final attempt failed.
 */
export async function alertJobExhausted(
  queue: string,
  jobId: string,
  details: Record<string, unknown>,
  message: string,
): Promise<void> {
  await sendAlert({
    kind: 'job_failure',
    message,
    details: { queue, jobId, ...details },
  })
}
