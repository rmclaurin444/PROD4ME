import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaffRequest } from '@/lib/admin-server'

export const dynamic = 'force-dynamic'
const STATUSES = ['NEW', 'TRIAGED', 'RESOLVED']

/** PATCH /api/admin/feedback/[id] — staff triage with audit row. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireStaffRequest(request, { mutation: true })
  if (gate instanceof NextResponse) return gate
  let body: { status?: unknown }
  try {
    body = (await request.json()) as { status?: unknown }
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const status = typeof body.status === 'string' ? body.status.toUpperCase() : ''
  if (!STATUSES.includes(status)) {
    return NextResponse.json({ error: `status must be one of ${STATUSES.join(', ')}` }, { status: 400 })
  }
  const { id } = await ctx.params
  const existing = await prisma.feedback.findUnique({
    where: { id },
    select: { id: true, status: true, userId: true },
  })
  if (!existing) return NextResponse.json({ error: 'Feedback not found' }, { status: 404 })
  const row = await prisma.feedback.update({
    where: { id },
    data: { status },
    select: { id: true, status: true },
  })
  await prisma.adminAction.create({
    data: {
      actorEmail: gate.email,
      actorRole: gate.role,
      actorUserId: gate.userId,
      action: 'FEEDBACK_STATUS',
      targetType: 'FEEDBACK',
      targetId: row.id,
      targetUserId: existing.userId,
      reason: `Status ${existing.status} → ${status}`,
      metadata: { from: existing.status, to: status },
    },
  })
  return NextResponse.json({ feedback: row })
}
