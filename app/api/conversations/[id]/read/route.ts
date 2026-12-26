import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { getParticipant, markConversationRead } from '@/lib/messaging'

/**
 * POST /api/conversations/[id]/read — sets lastReadAt to now and resets the
 * cached participant unreadCount for this conversation.
 */
export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const { id } = await ctx.params
  const participant = await getParticipant(id, verified.userId)
  if (!participant) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
  }

  await markConversationRead(id, verified.userId)

  return NextResponse.json({ ok: true })
}
