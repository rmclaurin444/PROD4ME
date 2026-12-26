import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaff } from '@/lib/admin-server'

export const dynamic = 'force-dynamic'

/** GET /api/admin/users/[id] — User 360 for the support console. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff()
  if (gate instanceof NextResponse) return gate
  const { id } = await ctx.params
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      role: true,
      bio: true,
      emailVerifiedAt: true,
      phone: true,
      phoneVerifiedAt: true,
      suspendedAt: true,
      suspendedBy: true,
      suspensionReason: true,
      sessionVersion: true,
      stripeAccountId: true,
      payoutsStatus: true,
      payoutSchedule: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { beats: true, payments: true, licenses: true, followers: true, following: true } },
      payments: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          amountCents: true,
          status: true,
          licenseType: true,
          createdAt: true,
          refundedAt: true,
          beat: { select: { id: true, title: true } },
          producer: { select: { id: true, username: true } },
        },
      },
      sales: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          amountCents: true,
          status: true,
          licenseType: true,
          createdAt: true,
          refundedAt: true,
          beat: { select: { id: true, title: true } },
          artist: { select: { id: true, username: true } },
        },
      },
      beats: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          title: true,
          visibility: true,
          price: true,
          createdAt: true,
          removedAt: true,
          removalReason: true,
          _count: { select: { licenses: true } },
        },
      },
      comments: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          text: true,
          createdAt: true,
          removedAt: true,
          removalReason: true,
          beat: { select: { id: true, title: true } },
        },
      },
      offersMade: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, status: true, amountCents: true, createdAt: true, beat: { select: { title: true } } },
      },
      offersReceived: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, status: true, amountCents: true, createdAt: true, beat: { select: { title: true } } },
      },
      feedback: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: {
          id: true,
          source: true,
          topic: true,
          message: true,
          status: true,
          email: true,
          fromAddress: true,
          createdAt: true,
        },
      },
      emailLogs: {
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { id: true, kind: true, refId: true, createdAt: true },
      },
    },
  })
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })
  const actions = await prisma.adminAction.findMany({
    where: { OR: [{ targetUserId: id }, { targetId: id }] },
    orderBy: { createdAt: 'desc' },
    take: 80,
  })
  return NextResponse.json({
    user: {
      ...user,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      phoneVerifiedAt: user.phoneVerifiedAt?.toISOString() ?? null,
      suspendedAt: user.suspendedAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      payments: user.payments.map(p => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
        refundedAt: p.refundedAt?.toISOString() ?? null,
      })),
      sales: user.sales.map(p => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
        refundedAt: p.refundedAt?.toISOString() ?? null,
      })),
      beats: user.beats.map(beat => ({
        ...beat,
        createdAt: beat.createdAt.toISOString(),
        removedAt: beat.removedAt?.toISOString() ?? null,
      })),
      commentList: user.comments.map(comment => ({
        ...comment,
        createdAt: comment.createdAt.toISOString(),
        removedAt: comment.removedAt?.toISOString() ?? null,
      })),
      offersMade: user.offersMade.map(o => ({ ...o, createdAt: o.createdAt.toISOString() })),
      offersReceived: user.offersReceived.map(o => ({ ...o, createdAt: o.createdAt.toISOString() })),
      feedback: user.feedback.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
      emailLogs: user.emailLogs.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })),
    },
    actions: actions.map(action => ({ ...action, createdAt: action.createdAt.toISOString() })),
    viewerRole: gate.role,
  })
}
