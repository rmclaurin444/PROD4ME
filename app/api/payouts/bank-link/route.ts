import { NextResponse } from 'next/server'
import { requirePayoutsProducer, stripeFailure, stripeErrorSummary } from '@/lib/payouts-route'
import { createBankUpdateLink, assertHttpsAppUrl } from '@/lib/payouts'
import { getAppUrl } from '@/lib/app-url'

export const dynamic = 'force-dynamic'

/**
 * POST /api/payouts/bank-link — a single-use Stripe-hosted link where the
 * producer adds or changes their bank account (Prompt 18, B6). It's an
 * Account Link with the `account_update` use case, which the Stripe docs
 * support for Accounts v2; the Express dashboard link (Prompt 17) is offered
 * in the same card for everything else. Bank details are collected and
 * stored by Stripe alone — PROD4ME never sees account or card numbers.
 */
export async function POST() {
  const gate = await requirePayoutsProducer({ needStripe: true, needActive: true })
  if (gate instanceof NextResponse) return gate
  const { producer, stripe } = gate

  const appUrl = getAppUrl()
  const httpsProblem = assertHttpsAppUrl(appUrl)
  if (httpsProblem) return NextResponse.json({ error: httpsProblem }, { status: 500 })

  try {
    const url = await createBankUpdateLink(stripe!, producer.stripeAccountId!, appUrl)
    return NextResponse.json({ url })
  } catch (error) {
    return stripeFailure('Bank account link', error)
  }
}
