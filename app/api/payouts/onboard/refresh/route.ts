import { NextResponse } from 'next/server'
import { getAppUrl } from '@/lib/app-url'
import { assertHttpsAppUrl, createOnboardingLink, ensureConnectedAccount } from '@/lib/payouts'
import { requirePayoutsProducer, stripeErrorSummary } from '@/lib/payouts-route'

export const dynamic = 'force-dynamic'

/**
 * GET /api/payouts/onboard/refresh — Stripe sends the producer here when an
 * onboarding link expired or was already used (Account Links are single-use
 * and short-lived). Creates a fresh link and redirects to it; on any problem,
 * back to the dashboard.
 */
export async function GET() {
  const appUrl = getAppUrl()
  const back = NextResponse.redirect(`${appUrl}/?view=dashboard&payouts=return`)

  const gate = await requirePayoutsProducer({ needStripe: true })
  if (gate instanceof NextResponse) {
    return gate.status === 401 ? NextResponse.redirect(`${appUrl}/login`) : back
  }
  if (assertHttpsAppUrl(appUrl)) return back

  try {
    const accountId = await ensureConnectedAccount(gate.stripe!, gate.producer)
    const url = await createOnboardingLink(gate.stripe!, accountId, appUrl, gate.producer.payoutsStatus === 'ACTIVE')
    return NextResponse.redirect(url)
  } catch (error) {
    console.error(`Payout onboarding refresh failed: ${stripeErrorSummary(error)}`)
    return back
  }
}
