import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export const dynamic = 'force-dynamic'

/** Verification status for the pending screen's polling (allowed for
 *  unverified users). No-store so a cached false can never trap the screen. */
export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE })
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { emailVerifiedAt: true },
  })

  return NextResponse.json({ verified: !!user?.emailVerifiedAt }, { headers: NO_STORE })
}
