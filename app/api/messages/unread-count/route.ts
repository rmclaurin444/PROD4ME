import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { unreadTotalForUser } from '@/lib/messaging'

/**
 * GET /api/messages/unread-count — total unread messages across the user's
 * conversations. Reads only the caller's ConversationParticipant rows.
 */
export async function GET() {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const count = await unreadTotalForUser(verified.userId)
  return NextResponse.json({ count })
}
