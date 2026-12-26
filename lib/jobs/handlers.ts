import type { Job } from 'pg-boss'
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
import { REFUND_RETRY_LIMIT, type EmailJob } from './queue.ts'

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
  try {
    await retryRefundPayment(job.data.paymentId)
  } catch (error) {
    if (job.retryCount >= REFUND_RETRY_LIMIT) {
      await sendAlert({
        kind: 'failed_refund',
        message: `Refund retries exhausted for payment ${job.data.paymentId}`,
        details: {
          paymentId: job.data.paymentId,
          jobId: job.id,
          error: error instanceof Error ? error.message : String(error),
        },
      })
    }
    throw error
  }
}

export async function handleBeatStatsRefresh(): Promise<void> {
  await refreshBeatStats()
}

export async function handleLeaderboardRefresh(): Promise<void> {
  await refreshLiveLeaderboard()
}
