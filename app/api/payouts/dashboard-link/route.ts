import { NextResponse } from 'next/server'
import { getAppUrl } from '@/lib/app-url'
import { createDashboardLink } from '@/lib/payouts'
import { requirePayoutsProducer, stripeErrorSummary } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/** Stripe refusing the request itself (vs. a temporary failure). */
function isUnsupported(error: unknown): boolean {
  const err = error as { type?: string; statusCode?: number }
  return err.type === 'StripeInvalidRequestError' || err.statusCode === 400 || err.statusCode === 404
}

async function dashboardLink(): Promise<NextResponse | { url: string }> {
  const gate = await requirePayoutsProducer({ needStripe: true })
  if (gate instanceof NextResponse) return gate
  const { producer } = gate
  if (!producer.stripeAccountId || producer.payoutsStatus === 'NOT_STARTED') {
    return NextResponse.json({ error: 'Set up payouts first', available: false }, { status: 409 })
  }
  try {
    return { url: await createDashboardLink(gate.stripe!, producer.stripeAccountId, getAppUrl()) }
  } catch (error) {
    console.warn(`Express dashboard link failed: ${stripeErrorSummary(error)}`)
    if (isUnsupported(error)) {
      // the Payouts card hides its "Open Stripe dashboard" button on this
      return NextResponse.json(
        { error: 'The Stripe dashboard is not available for this account', available: false },
        { status: 501 }
      )
    }
    return NextResponse.json({ error: 'Could not open the Stripe dashboard. Try again.' }, { status: 502 })
  }
}

/**
 * POST /api/payouts/dashboard-link — producer only. Returns { url } for the
 * producer's Stripe Express dashboard (payouts, bank account, tax info).
 */
export async function POST() {
  const result = await dashboardLink()
  return result instanceof NextResponse ? result : NextResponse.json({ url: result.url })
}

/** GET — the link's refresh_url: a fresh link and a redirect (or back to the dashboard). */
export async function GET() {
  const result = await dashboardLink()
  if (result instanceof NextResponse) return NextResponse.redirect(`${getAppUrl()}/?view=dashboard`)
  return NextResponse.redirect(result.url)
}
