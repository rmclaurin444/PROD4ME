import { prisma } from './prisma.ts'
import { EMAIL_TEMPLATES, sendEmail, escapeHtml } from './email.ts'
import { getAppUrl } from './app-url.ts'
import { issueVerificationToken } from './verification-token.ts'
import { sendPaymentEmails } from './emails/send.ts'
import { getStripe } from './stripe.ts'
import { setPayoutSchedule } from './payouts.ts'
import type { StaffSession } from './admin-server.ts'

export class ActionError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export const SUPPORT_ACTIONS = [
  'verify-email',
  'resend-verification',
  'resend-receipt',
  'clear-rate-limits',
  'force-logout',
  'add-note',
] as const

export const ADMIN_ACTIONS = [
  'suspend',
  'unsuspend',
  'remove-beat',
  'restore-beat',
  'remove-comment',
  'restore-comment',
] as const

export type AdminActionName = (typeof SUPPORT_ACTIONS)[number] | (typeof ADMIN_ACTIONS)[number]
const ALL_ACTIONS = new Set<string>([...SUPPORT_ACTIONS, ...ADMIN_ACTIONS])

type ActionBody = {
  action?: unknown
  reason?: unknown
  evidenceNote?: unknown
  userMessage?: unknown
  targetId?: unknown
}

function text(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

async function recordAudit(input: {
  actor: StaffSession
  action: string
  targetType: string
  targetId: string
  targetUserId?: string | null
  reason?: string
  evidenceNote?: string
  userMessage?: string
  metadata?: Record<string, unknown>
  result?: string
  errorSummary?: string
}) {
  await prisma.adminAction.create({
    data: {
      actorEmail: input.actor.email,
      actorRole: input.actor.role,
      actorUserId: input.actor.userId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      targetUserId: input.targetUserId ?? null,
      reason: input.reason || null,
      evidenceNote: input.evidenceNote || null,
      userMessage: input.userMessage || null,
      metadata: (input.metadata ?? null) as never,
      result: input.result ?? 'OK',
      errorSummary: input.errorSummary || null,
    },
  })
}

async function notify(email: string, content: Omit<Parameters<typeof sendEmail>[0], 'to'>): Promise<boolean> {
  try {
    const result = await sendEmail({ ...content, to: email })
    return result.sent
  } catch (error) {
    console.error(`Admin notification email failed: ${error instanceof Error ? error.message : String(error)}`)
    return false
  }
}

/**
 * Runs one staff action. Validates role, requires evidence/reason where
 * needed, writes audit, and sends user notifications best-effort.
 */
export async function runAdminAction(
  actor: StaffSession,
  targetUserId: string,
  body: ActionBody
): Promise<{ message: string; data?: Record<string, unknown> }> {
  const action = text(body.action, 60)
  if (!ALL_ACTIONS.has(action)) throw new ActionError('Unknown action')
  if ((ADMIN_ACTIONS as readonly string[]).includes(action) && actor.role !== 'ADMIN') {
    throw new ActionError('Admin access required for this action', 403)
  }
  const reason = text(body.reason)
  const evidenceNote = text(body.evidenceNote)
  const userMessage = text(body.userMessage)
  const targetId = text(body.targetId, 120)

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      role: true,
      phone: true,
      emailVerifiedAt: true,
      suspendedAt: true,
      sessionVersion: true,
      stripeAccountId: true,
      payoutsStatus: true,
      payoutSchedule: true,
    },
  })
  if (!user) throw new ActionError('User not found', 404)

  if (action === 'verify-email') {
    if (actor.role !== 'ADMIN' && !evidenceNote) {
      throw new ActionError('Evidence note is required for support staff manual email verification')
    }
    const already = !!user.emailVerifiedAt
    if (!already) {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } })
    }
    const emailed = await notify(user.email, EMAIL_TEMPLATES.emailVerifiedBySupport(userMessage || undefined))
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      evidenceNote,
      userMessage,
      metadata: { alreadyVerified: already, notified: emailed },
    })
    return { message: already ? 'Email was already verified.' : 'Email marked verified and user notified.' }
  }

  if (action === 'resend-verification') {
    if (user.emailVerifiedAt) throw new ActionError('This email is already verified')
    const token = await issueVerificationToken(user.id, 'EMAIL_VERIFY', user.email, 24 * 60 * 60 * 1000)
    const link = `${getAppUrl()}/verify-email?token=${token}`
    const emailed = await notify(user.email, EMAIL_TEMPLATES.verifyEmail(link))
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      metadata: { notified: emailed },
    })
    return { message: emailed ? 'Verification email sent.' : 'Verification email logged (no mail provider in dev).' }
  }

  if (action === 'resend-receipt') {
    const payment = await prisma.payment.findFirst({
      where: { status: 'SUCCEEDED', OR: [{ artistId: user.id }, { producerId: user.id }] },
      orderBy: { createdAt: 'desc' },
      select: { id: true, artistId: true, producerId: true },
    })
    if (!payment) throw new ActionError('No paid purchase or sale found for this user', 404)
    const isBuyer = payment.artistId === user.id
    await prisma.payment.update({
      where: { id: payment.id },
      data: isBuyer ? { receiptSentAt: null } : { saleNoticeSentAt: null },
    })
    await sendPaymentEmails(payment.id).catch(error => {
      console.error('Admin resend receipt failed:', error)
    })
    await recordAudit({
      actor,
      action,
      targetType: 'PAYMENT',
      targetId: payment.id,
      targetUserId: user.id,
      reason,
      metadata: { kind: isBuyer ? 'receipt' : 'saleNotice' },
    })
    return { message: isBuyer ? 'Receipt resend triggered.' : 'Sale notice resend triggered.' }
  }

  if (action === 'clear-rate-limits') {
    const needles = [user.id, user.email, user.username, user.phone].filter(
      (value): value is string => typeof value === 'string' && value.length > 0
    )
    const deleted = await prisma.rateLimit.deleteMany({
      where: { OR: needles.map(needle => ({ key: { contains: needle } })) },
    })
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      metadata: { deletedRows: deleted.count },
    })
    return { message: `Cleared ${deleted.count} rate-limit row(s).` }
  }

  if (action === 'force-logout') {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    })
    const emailed = await notify(user.email, EMAIL_TEMPLATES.forcedLogout())
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      metadata: { sessionVersion: updated.sessionVersion, notified: emailed },
    })
    return { message: 'Active sessions revoked and user notified.' }
  }

  if (action === 'add-note') {
    if (!reason) throw new ActionError('Note text is required')
    await recordAudit({
      actor,
      action: 'NOTE',
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      userMessage: userMessage || undefined,
    })
    return { message: 'Internal note added.' }
  }

  if (action === 'suspend') {
    if (user.id === actor.userId) throw new ActionError('You cannot suspend your own account')
    if (user.suspendedAt) throw new ActionError('User is already suspended', 409)
    if (!reason) throw new ActionError('Reason is required for suspension')
    let stripePauseWarning: string | null = null
    const previousSchedule = user.payoutSchedule
    if (user.role === 'PRODUCER' && user.stripeAccountId) {
      const stripe = getStripe()
      if (!stripe) {
        stripePauseWarning = 'Stripe is not configured; payout schedule was not changed.'
      } else {
        try {
          await setPayoutSchedule(stripe, user.stripeAccountId, 'MANUAL')
        } catch (error) {
          stripePauseWarning = `Could not move Stripe payout schedule to manual: ${
            error instanceof Error ? error.message : String(error)
          }`
        }
      }
    }
    await prisma.user.update({
      where: { id: user.id },
      data: {
        suspendedAt: new Date(),
        suspendedBy: actor.email,
        suspensionReason: reason,
        sessionVersion: { increment: 1 },
        ...(user.role === 'PRODUCER' ? { payoutSchedule: 'MANUAL' } : {}),
      },
    })
    const emailed = await notify(user.email, EMAIL_TEMPLATES.accountSuspended(userMessage || undefined))
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      userMessage,
      metadata: { previousSchedule, stripePauseWarning, notified: emailed },
    })
    return {
      message: stripePauseWarning ? `User suspended. ${stripePauseWarning}` : 'User suspended and notified.',
    }
  }

  if (action === 'unsuspend') {
    if (!user.suspendedAt) throw new ActionError('User is not suspended', 409)
    let restoreWarning: string | null = null
    const prior = await prisma.adminAction.findFirst({
      where: { action: 'suspend', targetUserId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true },
    })
    const priorMeta = (prior?.metadata ?? {}) as { previousSchedule?: string }
    const previousSchedule =
      priorMeta.previousSchedule === 'DAILY' || priorMeta.previousSchedule === 'WEEKLY'
        ? priorMeta.previousSchedule
        : null
    let nextSchedule = user.payoutSchedule
    if (user.role === 'PRODUCER' && previousSchedule && user.stripeAccountId) {
      const stripe = getStripe()
      if (stripe) {
        try {
          await setPayoutSchedule(stripe, user.stripeAccountId, previousSchedule)
          nextSchedule = previousSchedule as typeof user.payoutSchedule
        } catch (error) {
          restoreWarning = `Could not restore Stripe payout schedule: ${
            error instanceof Error ? error.message : String(error)
          }`
        }
      }
    }
    await prisma.user.update({
      where: { id: user.id },
      data: {
        suspendedAt: null,
        suspendedBy: null,
        suspensionReason: null,
        ...(user.role === 'PRODUCER' ? { payoutSchedule: nextSchedule } : {}),
      },
    })
    const emailed = await notify(user.email, EMAIL_TEMPLATES.accountUnsuspended(userMessage || undefined))
    await recordAudit({
      actor,
      action,
      targetType: 'USER',
      targetId: user.id,
      targetUserId: user.id,
      reason,
      userMessage,
      metadata: { restoredSchedule: nextSchedule, restoreWarning, notified: emailed },
    })
    return { message: restoreWarning ? `User unsuspended. ${restoreWarning}` : 'User unsuspended and notified.' }
  }

  if (action === 'remove-beat' || action === 'restore-beat') {
    if (!targetId) throw new ActionError('Beat id is required')
    const beat = await prisma.beat.findUnique({
      where: { id: targetId },
      select: { id: true, title: true, producerId: true, removedAt: true },
    })
    if (!beat) throw new ActionError('Beat not found', 404)
    if (beat.producerId !== user.id) throw new ActionError('Beat does not belong to this user')
    if (action === 'remove-beat') {
      if (!reason) throw new ActionError('Reason is required for removal')
      await prisma.beat.update({
        where: { id: beat.id },
        data: { removedAt: new Date(), removedBy: actor.email, removalReason: reason },
      })
      const emailed = await notify(user.email, EMAIL_TEMPLATES.beatRemoved(beat.title, userMessage || undefined))
      await recordAudit({
        actor,
        action,
        targetType: 'BEAT',
        targetId: beat.id,
        targetUserId: user.id,
        reason,
        userMessage,
        metadata: { title: beat.title, notified: emailed },
      })
      return { message: 'Beat removed from public view and producer notified.' }
    }
    if (!beat.removedAt) throw new ActionError('Beat is not removed', 409)
    await prisma.beat.update({
      where: { id: beat.id },
      data: { removedAt: null, removedBy: null, removalReason: null },
    })
    const emailed = await notify(user.email, EMAIL_TEMPLATES.beatRestored(beat.title))
    await recordAudit({
      actor,
      action,
      targetType: 'BEAT',
      targetId: beat.id,
      targetUserId: user.id,
      reason,
      metadata: { title: beat.title, notified: emailed },
    })
    return { message: 'Beat restored and producer notified.' }
  }

  if (action === 'remove-comment' || action === 'restore-comment') {
    if (!targetId) throw new ActionError('Comment id is required')
    const comment = await prisma.comment.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        authorId: true,
        removedAt: true,
        text: true,
        beat: { select: { id: true, title: true } },
      },
    })
    if (!comment) throw new ActionError('Comment not found', 404)
    if (comment.authorId !== user.id) throw new ActionError('Comment does not belong to this user')
    if (action === 'remove-comment') {
      if (!reason) throw new ActionError('Reason is required for removal')
      await prisma.$transaction(async tx => {
        const claimed = await tx.comment.updateMany({
          where: { id: comment.id, removedAt: null },
          data: { removedAt: new Date(), removedBy: actor.email, removalReason: reason },
        })
        if (claimed.count === 1) {
          await tx.beat.updateMany({
            where: { id: comment.beat.id, comments: { gt: 0 } },
            data: { comments: { decrement: 1 } },
          })
        }
      })
      const emailed = await notify(
        user.email,
        EMAIL_TEMPLATES.commentRemoved(comment.beat.title, userMessage || undefined)
      )
      await recordAudit({
        actor,
        action,
        targetType: 'COMMENT',
        targetId: comment.id,
        targetUserId: user.id,
        reason,
        userMessage,
        metadata: { beatId: comment.beat.id, beatTitle: comment.beat.title, notified: emailed },
      })
      return { message: 'Comment removed and author notified.' }
    }
    if (!comment.removedAt) throw new ActionError('Comment is not removed', 409)
    await prisma.$transaction(async tx => {
      const claimed = await tx.comment.updateMany({
        where: { id: comment.id, removedAt: { not: null } },
        data: { removedAt: null, removedBy: null, removalReason: null },
      })
      if (claimed.count === 1) {
        await tx.beat.update({ where: { id: comment.beat.id }, data: { comments: { increment: 1 } } })
      }
    })
    const emailed = await notify(user.email, EMAIL_TEMPLATES.commentRestored(comment.beat.title))
    await recordAudit({
      actor,
      action,
      targetType: 'COMMENT',
      targetId: comment.id,
      targetUserId: user.id,
      reason,
      metadata: { beatId: comment.beat.id, beatTitle: comment.beat.title, notified: emailed },
    })
    return { message: 'Comment restored and author notified.' }
  }

  throw new ActionError('Unknown action')
}

/** Small export used by tests and API error handling. */
export { escapeHtml }
