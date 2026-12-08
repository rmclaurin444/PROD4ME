import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { isAdmin } from '@/lib/admin'
import { devPanelEnabled } from '@/lib/dev-seed'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

const STATUSES = ['NEW', 'TRIAGED', 'RESOLVED']

/**
 * PATCH /api/dev/feedback/[id] — admin triage: { status: NEW | TRIAGED | RESOLVED }.
 * Only admins, only in environments where the dev panel is enabled.
 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (!devPanelEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (!isAdmin(verified.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  let body: { status?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const status = typeof body.status === 'string' ? body.status.toUpperCase() : ''
  if (!STATUSES.includes(status)) {
    return NextResponse.json(
      { error: `status must be one of ${STATUSES.join(', ')}` },
      { status: 400 }
    )
  }

  const { id } = await ctx.params
  const existing = await prisma.feedback.findUnique({ where: { id }, select: { id: true } })
  if (!existing) return NextResponse.json({ error: 'Feedback not found' }, { status: 404 })

  const row = await prisma.feedback.update({
    where: { id },
    data: { status },
    select: { id: true, status: true },
  })
  return NextResponse.json({ feedback: row })
}
