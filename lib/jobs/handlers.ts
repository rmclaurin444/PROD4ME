import type { Job, JobWithMetadata } from 'pg-boss'
import { sendAlert } from '../alerts.ts'
import {
  sendExclusiveSoldEmails,
  sendFreeClaimEmail,
  sendOfferEmail,
  sendOfferExpiredEmails,
  sendPaymentEmails,
  sendPayoutFailedEmail,
} from '../emails/send.ts'
import { retryRefundPayment } from '../finalize.ts'
import { rebuildUserVector } from '../recommendations/vectors.ts'
import { refreshBeatStats } from '../recommendations/stats.ts'
import { refreshLiveLeaderboard } from '../leaderboard/live.ts'
import { processYouTubeImport } from '../youtube/processor.ts'
import { cleanupExpiredYouTubeImports } from '../youtube/cleanup.ts'
import { QUEUE_NAMES, type EmailJob } from './queue.ts'

export async function handleTasteRebuild(job: Job<{ userId: string }>): Promise<void> {
  await rebuildUserVector(job.data.userId)
}

export async function handleEmailJob(job: Job<EmailJob>): Promise<void> {
  const email = job.data
  switch (email.type) {
    case 'offer':
      await sendOfferEmail(email.event, email.offerId)
      return
    case 'offer-expired':
      await sendOfferExpiredEmails(email.offerIds)
      return
    case 'free-claim':
      await sendFreeClaimEmail(email.licenseId)
      return
    case 'payout-failed':
      await sendPayoutFailedEmail(email.payoutId)
      return
    case 'payment':
      await sendPaymentEmails(email.paymentId)
      return
    case 'exclusive-sold':
      await sendExclusiveSoldEmails(email.offerIds)
      return
  }
}

export async function handleRefundRetry(job: Job<{ paymentId: string }>): Promise<void> {
  await retryRefundPayment(job.data.paymentId)
}

/** One alert per dead-lettered job (from either the email or refund queue). */
export async function handleDeadLetterJob(job: JobWithMetadata<unknown>): Promise<void> {
  const sourceQueue = job.sourceName ?? job.name
  const originalJobId = job.sourceId ?? job.id
  const ids: Record<string, unknown> = {}
  if (job.data && typeof job.data === 'object') {
    const data = job.data as Record<string, unknown>
    for (const key of ['paymentId', 'offerId', 'offerIds', 'licenseId', 'payoutId']) {
      if (data[key] !== undefined) ids[key] = data[key]
    }
  }
  await sendAlert({
    kind: sourceQueue === QUEUE_NAMES.refundRetry ? 'failed_refund' : 'job_failure',
    message: `Job dead-lettered from ${sourceQueue} (${originalJobId})`,
    details: {
      jobId: originalJobId,
      queue: sourceQueue,
      ...ids,
    },
  })
}

export async function handleBeatStatsRefresh(): Promise<void> {
  await refreshBeatStats()
}

export async function handleLeaderboardRefresh(): Promise<void> {
  await refreshLiveLeaderboard()
}

export async function handleYouTubeImport(job: Job<{ importId: string }>): Promise<void> {
  await processYouTubeImport(job.data.importId)
}

export async function handleYouTubeImportCleanup(): Promise<void> {
  await cleanupExpiredYouTubeImports()
}
