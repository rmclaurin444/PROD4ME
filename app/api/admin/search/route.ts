import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaff } from '@/lib/admin-server'

export const dynamic = 'force-dynamic'

/** GET /api/admin/search?q= — staff-only global search. */
export async function GET(request: Request) {
  const gate = await requireStaff()
  if (gate instanceof NextResponse) return gate
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim()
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
  if (q.length < 1) {
    const [users, totalUsers] = await Promise.all([
      prisma.user.findMany({
        select: userSelect,
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.user.count(),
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
      beats: [],
      payments: [],
      feedback: [],
    })
  }
  const contains = { contains: q, mode: 'insensitive' as const }
  const [users, beats, payments, feedback] = await Promise.all([
    prisma.user.findMany({
      where: {
        OR: [{ id: contains }, { email: contains }, { username: contains }, { name: contains }, { phone: contains }],
      },
      select: userSelect,
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
    prisma.beat.findMany({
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
    }),
    prisma.payment.findMany({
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
    }),
    prisma.feedback.findMany({
      where: { OR: [{ id: contains }, { email: contains }, { fromAddress: contains }, { topic: contains }, { message: contains }] },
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
    }),
  ])
  return NextResponse.json({
    users: users.map(user => ({
      ...user,
      emailVerified: user.emailVerifiedAt !== null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      suspendedAt: user.suspendedAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
    })),
    totalUsers: users.length,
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
