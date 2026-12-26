import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaff } from '@/lib/admin-server'

export const dynamic = 'force-dynamic'

/** GET /api/admin/search?q= — staff-only global search. */
export async function GET(request: Request) {
  const gate = await requireStaff()
  if (gate instanceof NextResponse) return gate
  const params = new URL(request.url).searchParams
  const q = (params.get('q') ?? '').trim()
  const parsedLimit = Number.parseInt(params.get('limit') ?? '50', 10)
  const parsedOffset = Number.parseInt(params.get('offset') ?? '0', 10)
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 50
  const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0
  const userSelect = {
    id: true,
    email: true,
    username: true,
    name: true,
    role: true,
    emailVerifiedAt: true,
    suspendedAt: true,
    createdAt: true,
  } as const
  const contains = { contains: q, mode: 'insensitive' as const }
  const userWhere = q
    ? {
        OR: [
          { id: contains },
          { email: contains },
          { username: contains },
          { name: contains },
          { phone: contains },
        ],
      }
    : {}
  const includeOtherKinds = q.length > 0 && offset === 0
  const [users, totalUsers, beats, payments, feedback] = await Promise.all([
    prisma.user.findMany({
      where: userWhere,
      select: userSelect,
      orderBy: { createdAt: 'desc' },
      skip: offset,
      take: limit,
    }),
    prisma.user.count({ where: userWhere }),
    includeOtherKinds
      ? prisma.beat.findMany({
          where: { OR: [{ id: contains }, { title: contains }] },
          select: {
            id: true,
            title: true,
            visibility: true,
            removedAt: true,
            producerId: true,
            producer: { select: { username: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      : Promise.resolve([]),
    includeOtherKinds
      ? prisma.payment.findMany({
          where: {
            OR: [{ id: contains }, { stripeSessionId: contains }, { stripePaymentIntentId: contains }],
          },
          select: {
            id: true,
            amountCents: true,
            status: true,
            createdAt: true,
            beat: { select: { title: true } },
            artist: { select: { id: true, username: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      : Promise.resolve([]),
    includeOtherKinds
      ? prisma.feedback.findMany({
          where: {
            OR: [
              { id: contains },
              { email: contains },
              { fromAddress: contains },
              { topic: contains },
              { message: contains },
            ],
          },
          select: {
            id: true,
            userId: true,
            source: true,
            status: true,
            topic: true,
            message: true,
            email: true,
            fromAddress: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 15,
        })
      : Promise.resolve([]),
  ])
  return NextResponse.json({
    users: users.map(user => ({
      ...user,
      emailVerified: user.emailVerifiedAt !== null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      suspendedAt: user.suspendedAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
    })),
    totalUsers,
    offset,
    limit,
    hasMore: offset + users.length < totalUsers,
    beats: beats.map(beat => ({
      ...beat,
      removedAt: beat.removedAt?.toISOString() ?? null,
    })),
    payments: payments.map(payment => ({
      ...payment,
      createdAt: payment.createdAt.toISOString(),
    })),
    feedback: feedback.map(row => ({
      ...row,
      message: row.message.slice(0, 240),
      createdAt: row.createdAt.toISOString(),
    })),
  })
}
