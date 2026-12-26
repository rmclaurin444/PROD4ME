import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaff } from '@/lib/admin-server'

export const dynamic = 'force-dynamic'
const STATUSES = ['NEW', 'TRIAGED', 'RESOLVED']

/** GET /api/admin/feedback?status=&q= — support inbox / feedback triage. */
export async function GET(request: Request) {
  const gate = await requireStaff()
  if (gate instanceof NextResponse) return gate
  const url = new URL(request.url)
  const status = (url.searchParams.get('status') ?? '').trim().toUpperCase()
  const q = (url.searchParams.get('q') ?? '').trim()
  const where: Record<string, unknown> = {}
  if (status && STATUSES.includes(status)) where.status = status
  if (q) {
    where.OR = [
      { message: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { fromAddress: { contains: q, mode: 'insensitive' } },
      { topic: { contains: q, mode: 'insensitive' } },
      { user: { is: { OR: [{ email: { contains: q, mode: 'insensitive' } }, { username: { contains: q, mode: 'insensitive' } }] } } },
    ]
  }
  const rows = await prisma.feedback.findMany({
    where: where as never,
    orderBy: { createdAt: 'desc' },
    take: 150,
    select: {
      id: true,
      userId: true,
      email: true,
      source: true,
      topic: true,
      message: true,
      status: true,
      fromAddress: true,
      createdAt: true,
      user: { select: { id: true, username: true, name: true, email: true, suspendedAt: true } },
    },
  })
  return NextResponse.json({
    feedback: rows.map(row => ({
      id: row.id,
      userId: row.userId ?? row.user?.id ?? null,
      source: row.source,
      topic: row.topic,
      message: row.message,
      status: row.status,
      email: row.email ?? row.user?.email ?? row.fromAddress,
      author: row.user ? `@${row.user.username}` : row.fromAddress ?? '(guest)',
      user: row.user
        ? { id: row.user.id, username: row.user.username, name: row.user.name, suspended: row.user.suspendedAt !== null }
        : null,
      createdAt: row.createdAt.toISOString(),
    })),
  })
}
