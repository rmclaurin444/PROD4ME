import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { isAdmin } from '@/lib/admin'
import { devPanelEnabled } from '@/lib/dev-seed'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const STATUSES = ['NEW', 'TRIAGED', 'RESOLVED']

async function guard(): Promise<NextResponse | null> {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (!devPanelEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!isAdmin(verified.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return null
}

/**
 * GET /api/dev/feedback?status=NEW — admin feedback tab. Lists rows newest
 * first (optionally filtered by status), with the author's username resolved.
 */
export async function GET(request: Request) {
  const blocked = await guard()
  if (blocked) return blocked

  const status = new URL(request.url).searchParams.get('status')
  const rows = await prisma.feedback.findMany({
    where: status && STATUSES.includes(status.toUpperCase()) ? { status: status.toUpperCase() } : {},
    orderBy: { createdAt: 'desc' },
    take: 200,
    select: {
      id: true,
      userId: true,
      email: true,
      source: true,
      message: true,
      status: true,
      fromAddress: true,
      createdAt: true,
      user: { select: { username: true, name: true } },
    },
  })

  return NextResponse.json({
    feedback: rows.map(row => ({
      id: row.id,
      source: row.source,
      message: row.message,
      status: row.status,
      email: row.email ?? row.fromAddress,
      author: row.user?.username ?? row.fromAddress ?? '(guest)',
      createdAt: row.createdAt.toISOString(),
    })),
  })
}
