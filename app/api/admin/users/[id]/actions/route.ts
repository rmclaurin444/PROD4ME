import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireStaffRequest } from '@/lib/admin-server'
import { ActionError, runAdminAction } from '@/lib/admin-actions'

export const dynamic = 'force-dynamic'

/** POST /api/admin/users/[id]/actions — staff support action on a user. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const gate = await requireStaffRequest(request, { mutation: true })
  if (gate instanceof NextResponse) return gate
  const { id } = await ctx.params
  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  try {
    const result = await runAdminAction(gate, id, body)
    return NextResponse.json({ ok: true, ...result })
  } catch (error) {
    if (error instanceof ActionError) {
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 2000) : ''
      await prisma.adminAction
        .create({
          data: {
            actorEmail: gate.email,
            actorRole: gate.role,
            actorUserId: gate.userId,
            action: typeof body.action === 'string' ? body.action.slice(0, 60) : 'UNKNOWN',
            targetType: 'USER',
            targetId: id,
            targetUserId: id,
            reason: reason || null,
            result: 'FAILED',
            errorSummary: error.message.slice(0, 500),
          },
        })
        .catch(() => undefined)
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Admin action failed:', error)
    return NextResponse.json({ error: 'Action failed' }, { status: 500 })
  }
}
