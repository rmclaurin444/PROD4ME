/**
 * Separate Railway worker service: consumes the pg-boss queues for taste
 * vector rebuilds, transactional emails, failed-refund retries and the
 * periodic feed stats refresh.
 *
 * Run locally: DATABASE_URL=... node --env-file=.env --env-file=.env.local --import tsx worker/index.ts
 * (or pnpm worker with the variables already exported).
 */
import type { Job } from 'pg-boss'
import { enforceProductionEnv } from '../lib/env.ts'
import { createBoss, ensureQueues, QUEUE_NAMES } from '../lib/jobs/queue.ts'
import {
  handleBeatStatsRefresh,
  handleDeadLetterJob,
  handleEmailJob,
  handleLeaderboardRefresh,
  handleRefundRetry,
  handleTasteRebuild,
  handleYouTubeImport,
  handleYouTubeImportCleanup,
} from '../lib/jobs/handlers.ts'
import { hasCurrentWeekLeaderboard } from '../lib/leaderboard/live.ts'
import { isBeatStatsReady } from '../lib/recommendations/stats.ts'
import { prisma } from '../lib/prisma.ts'

async function main() {
  // Same startup check as the web app, before connecting to the database or
  // queue. NODE_ENV=production must be set on the worker service for required
  // variables (including APP_URL) to be enforced.
  enforceProductionEnv()

  const boss = createBoss('worker')
  await boss.start()
  await ensureQueues(boss)

  await boss.work<{ userId: string }>(QUEUE_NAMES.tasteRebuild, async jobs => {
    for (const job of jobs) await handleTasteRebuild(job)
  })
  await boss.work<import('../lib/jobs/queue.ts').EmailJob>(QUEUE_NAMES.email, async jobs => {
    for (const job of jobs) await handleEmailJob(job)
  })
  await boss.work<{ paymentId: string }>(QUEUE_NAMES.refundRetry, async jobs => {
    for (const job of jobs) await handleRefundRetry(job)
  })
  await boss.work(QUEUE_NAMES.beatStatsRefresh, async () => {
    await handleBeatStatsRefresh()
  })
  await boss.work(QUEUE_NAMES.leaderboardRefresh, async () => {
    await handleLeaderboardRefresh()
  })
  await boss.work<{ importId: string }>(
    QUEUE_NAMES.youtubeImport,
    { localConcurrency: 2, batchSize: 1 },
    async jobs => {
      for (const job of jobs) await handleYouTubeImport(job)
    },
  )
  await boss.work(QUEUE_NAMES.youtubeImportCleanup, async () => {
    await handleYouTubeImportCleanup()
  })
  await boss.work(QUEUE_NAMES.deadLetter, { includeMetadata: true }, async jobs => {
    for (const job of jobs) await handleDeadLetterJob(job)
  })

  // Refresh feed stats every 5 minutes and the live leaderboard every 10.
  await boss.schedule(QUEUE_NAMES.beatStatsRefresh, '*/5 * * * *')
  await boss.schedule(QUEUE_NAMES.leaderboardRefresh, '*/10 * * * *')
  // Delete unpublished YouTube import files after 24 hours.
  await boss.schedule(QUEUE_NAMES.youtubeImportCleanup, '0 * * * *')
  if (!(await isBeatStatsReady())) {
    await boss.send(QUEUE_NAMES.beatStatsRefresh, {})
  }
  if (!(await hasCurrentWeekLeaderboard())) {
    await boss.send(QUEUE_NAMES.leaderboardRefresh, {})
  }

  console.log('PROD4ME worker started; queues:', Object.values(QUEUE_NAMES).join(', '))

  let stopping = false
  const shutdown = async (signal: string) => {
    if (stopping) return
    stopping = true
    console.log(`Worker received ${signal}, stopping...`)
    await boss.stop({ graceful: true, timeout: 30_000 }).catch(error =>
      console.error('Worker stop error:', error),
    )
    await prisma.$disconnect().catch(() => {})
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch(error => {
  console.error('Worker failed to start:', error)
  process.exit(1)
})

export type { Job }
