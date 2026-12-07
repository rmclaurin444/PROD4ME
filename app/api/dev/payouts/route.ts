import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/admin'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { devPanelEnabled } from '@/lib/dev-seed'
import { getAppUrl } from '@/lib/app-url'
import { assertHttpsAppUrl, ensureConnectedAccount } from '@/lib/payouts'
import { stripeErrorSummary } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/**
 * Dev-only payouts tooling (admin). Real Stripe Connect onboarding is hosted
 * by Stripe and needs a public HTTPS return URL, so on a dev machine a
 * producer cannot reach ACTIVE by hand. These actions put an account into the
 * states the app gates on, so paid-beat flows can be exercised locally.
 *
 * Deliberately split by side effect:
 *   verify-email    — DB only. Clears the email-verification gate.
 *   enable-payouts  — DB only. ACTIVE + a clearly fake `acct_dev_…` id.
 *                     Enough to publish and list paid beats. NOT enough for
 *                     real checkout: Stripe rejects a destination it doesn't
 *                     know, so `checkoutReady` comes back false.
 *   connect-stripe  — calls Stripe and creates a real test connected account.
 *                     The only action that touches Stripe, so it is never
 *                     implied by the others.
 *   reset-payouts   — back to NOT_STARTED with no account id.
 *
 * Never reachable in production unless DEV_PANEL=1, and always admin-only.
 */
const ACTIONS = ['verify-email', 'enable-payouts', 'connect-stripe', 'reset-payouts'] as const
type Action = (typeof ACTIONS)[number]

/** A fake id is obvious on sight, so nobody mistakes it for a Stripe object. */
const devAccountId = (userId: string) => `acct_dev_${userId.slice(0, 16)}`
const isDevAccountId = (id: string | null) => id !== null && id.startsWith('acct_dev_')

async function adminGuard(): Promise<NextResponse | null> {
  if (!devPanelEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isAdmin(session.user.email)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return null
}

function serialize(u: {
  id: string
  email: string
  username: string | null
  role: string
  emailVerifiedAt: Date | null
  payoutsStatus: string
  stripeAccountId: string | null
  _count?: { beats: number }
}) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    role: u.role,
    emailVerified: u.emailVerifiedAt !== null,
    payoutsStatus: u.payoutsStatus,
    stripeAccountId: u.stripeAccountId,
    devAccount: isDevAccountId(u.stripeAccountId),
    beats: u._count?.beats ?? 0,
  }
}

/** Producers first (they're the ones with payouts), then everyone else. */
export async function GET() {
  const blocked = await adminGuard()
  if (blocked) return blocked

  const users = await prisma.user.findMany({
    select: {
      id: true,
      email: true,
      username: true,
      role: true,
      emailVerifiedAt: true,
      payoutsStatus: true,
      stripeAccountId: true,
      _count: { select: { beats: true } },
    },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  })

  const appUrl = getAppUrl()
  return NextResponse.json({
    users: users.map(serialize),
    context: {
      appUrl,
      appUrlProblem: assertHttpsAppUrl(appUrl),
      stripeConfigured: Boolean(getStripe()),
    },
  })
}

export async function POST(request: Request) {
  const blocked = await adminGuard()
  if (blocked) return blocked

  let body: { userId?: string; action?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { userId } = body
  const action = body.action as Action | undefined
  if (!userId || !action || !ACTIONS.includes(action)) {
    return NextResponse.json({ error: `userId and action (${ACTIONS.join(', ')}) are required` }, { status: 400 })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, role: true, stripeAccountId: true, emailVerifiedAt: true },
  })
  if (!user) return NextResponse.json({ error: 'No such user' }, { status: 404 })

  // Payout state only means something for producers; roles are permanent, so
  // this is a mistake to catch rather than something to work around.
  if (action !== 'verify-email' && user.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers have payouts' }, { status: 400 })
  }

  let note = ''
  let checkoutReady = false

  if (action === 'verify-email') {
    if (!user.emailVerifiedAt) {
      await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } })
      note = 'Email marked verified.'
    } else {
      note = 'Email was already verified.'
    }
  }

  if (action === 'enable-payouts') {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        payoutsStatus: 'ACTIVE',
        stripeAccountId: user.stripeAccountId ?? devAccountId(user.id),
      },
    })
    note = isDevAccountId(user.stripeAccountId ?? devAccountId(user.id))
      ? 'Payouts ACTIVE with a fake dev account — paid beats can be published. Real checkout will fail until a real account is connected.'
      : 'Payouts ACTIVE, keeping the existing Stripe account.'
    checkoutReady = !isDevAccountId(user.stripeAccountId ?? devAccountId(user.id))
  }

  if (action === 'connect-stripe') {
    const stripe = getStripe()
    if (!stripe) return NextResponse.json({ error: 'STRIPE_SECRET_KEY is not set' }, { status: 503 })
    if (isDevAccountId(user.stripeAccountId)) {
      // A fake id would short-circuit ensureConnectedAccount.
      await prisma.user.update({ where: { id: user.id }, data: { stripeAccountId: null } })
      user.stripeAccountId = null
    }
    try {
      const accountId = await ensureConnectedAccount(stripe, {
        id: user.id,
        email: user.email,
        username: user.username ?? user.email,
        stripeAccountId: user.stripeAccountId,
      })
      note =
        `Created Stripe test account ${accountId}. Its capabilities are still pending until onboarding ` +
        'is completed, so Stripe may refuse it as a charge destination.'
    } catch (error) {
      console.error(`Dev connect-stripe failed: ${stripeErrorSummary(error)}`)
      return NextResponse.json({ error: `Stripe refused the account: ${stripeErrorSummary(error)}` }, { status: 502 })
    }
  }

  if (action === 'reset-payouts') {
    await prisma.user.update({
      where: { id: user.id },
      data: { payoutsStatus: 'NOT_STARTED', stripeAccountId: null },
    })
    note = 'Payouts reset. Any real Stripe account is now orphaned (it still exists in Stripe).'
  }

  const after = await prisma.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      email: true,
      username: true,
      role: true,
      emailVerifiedAt: true,
      payoutsStatus: true,
      stripeAccountId: true,
    },
  })
  return NextResponse.json({ user: after ? serialize(after) : null, note, checkoutReady })
}
