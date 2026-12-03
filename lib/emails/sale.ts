import {
  appLinks,
  esc,
  formatDateTime,
  formatAmount,
  licenseLabel,
  preferencesFooterHtml,
  TEST_MODE_NOTICE,
  type EmailBody,
  type LicenseKind,
} from './shared.ts'

/** Sale notification to the producer (respects User.emailSales). */
export function saleNoticeEmail(input: {
  beatTitle: string
  buyerUsername: string
  licenseType: LicenseKind
  amountCents: number
  /** Prompt 17: the producer's share after the platform fee (null before Stripe Connect) */
  producerAmountCents?: number | null
  date: Date
  testMode: boolean
}): EmailBody {
  const earned = typeof input.producerAmountCents === 'number' ? input.producerAmountCents : null
  return {
    subject: `You made a sale — ${input.beatTitle}`,
    heading: 'You made a sale',
    lines: [
      `@${esc(input.buyerUsername)} licensed <b>${esc(input.beatTitle)}</b>.`,
      ...(earned !== null
        ? [
            `You earned <b>${formatAmount(earned)}</b> after the PROD4ME fee. Stripe sends it to your bank on your payout schedule.`,
          ]
        : []),
    ],
    rows: [
      ['Beat', input.beatTitle],
      ['Buyer', `@${input.buyerUsername}`],
      ['License', `${licenseLabel(input.licenseType)} license`],
      ['Sale price', formatAmount(input.amountCents)],
      ...(earned !== null ? ([['You earned', formatAmount(earned)]] as [string, string][]) : []),
      ['Date', formatDateTime(input.date)],
    ],
    ...(input.testMode ? { notice: TEST_MODE_NOTICE } : {}),
    ctaLabel: 'Open your dashboard',
    link: appLinks.dashboard(),
    footerHtml: preferencesFooterHtml(),
  }
}
