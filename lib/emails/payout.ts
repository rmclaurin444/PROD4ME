import { appLinks, esc, formatAmount, preferencesFooterHtml, TEST_MODE_NOTICE, type EmailBody } from './shared.ts'

/**
 * Payout emails to the producer (Prompt 18). They respect User.emailSales
 * (the "Sales of my beats" toggle) like sale notices.
 */

/** payout.failed: what failed, why, and how to fix it. */
export function payoutFailedEmail(input: {
  amountCents: number
  reason: string | null
  bankLast4: string | null
  testMode: boolean
}): EmailBody {
  return {
    subject: `Your payout of ${formatAmount(input.amountCents)} failed`,
    heading: 'Your payout failed',
    lines: [
      `Your payout of <b>${formatAmount(input.amountCents)}</b> to your bank${input.bankLast4 ? ` ending in ${esc(input.bankLast4)}` : ''} failed${input.reason ? `: ${esc(input.reason)}` : ''}.`,
      'The money is back in your PROD4ME balance. <b>Update your bank account</b> so your next payout can go through.',
    ],
    rows: [
      ['Amount', formatAmount(input.amountCents)],
      ...(input.bankLast4 ? ([['Bank account', `•••• ${input.bankLast4}`]] as [string, string][]) : []),
      ...(input.reason ? ([['Reason', input.reason]] as [string, string][]) : []),
    ],
    ...(input.testMode ? { notice: TEST_MODE_NOTICE } : {}),
    ctaLabel: 'Update your bank account',
    link: `${appLinks.dashboard()}&payouts=bank`,
    footerHtml: preferencesFooterHtml(),
  }
}
