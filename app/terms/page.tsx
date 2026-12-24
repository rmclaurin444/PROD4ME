import type { Metadata } from 'next'
import { LegalPage, type LegalSection } from '@/components/legal/legal-page'
import { getFeeBps } from '@/lib/platform-settings'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms that apply when you use PROD4ME.',
}

function sections(feePercent: string): LegalSection[] {
  return [
    {
      id: 'service',
      title: 'What PROD4ME does',
      body: [
        'PROD4ME is a marketplace where producers upload beats and artists discover, stream, make offers on, and license them. PROD4ME is operated by 444ENT (Rahsun McLaurin), Georgia, USA.',
        'By creating an account or using PROD4ME, you agree to these Terms of Service and our Privacy Policy. If you do not agree, do not use the service.',
        'We may change, add, or remove features at any time. Some features (such as Studio) may be marked as coming soon or experimental.',
      ],
    },
    {
      id: 'accounts',
      title: 'Accounts and eligibility',
      body: [
        'You must be at least 13 years old to create an account. If you are under the age of majority where you live, you may only use PROD4ME with the permission of a parent or legal guardian.',
        'You are responsible for your account, for keeping your password secure, and for everything that happens under your account. You must give accurate information, including a working email address that you verify.',
        'One person may not impersonate another person or create accounts to evade restrictions, abuse promotions, or interfere with the service. We may suspend or close accounts that break these terms or harm other users.',
      ],
    },
    {
      id: 'content',
      title: 'Your content and beat licensing',
      body: [
        'You keep ownership of the beats, artwork, profile images, messages, and other content you upload. You give PROD4ME a license to host, store, display, stream, and distribute that content as needed to run the service.',
        'Producers confirm they own or have the rights to everything they upload, and that it does not infringe anyone else’s rights. Producers are responsible for obtaining any necessary clearances for samples, artwork, and other material.',
        'Feed playback is a full-length, inaudibly watermarked audio preview, not the clean master. The clean master is delivered only through a license download or a free-beat download. Producers confirm they have the rights to upload their audio and artwork.',
        'When an artist obtains a license (paid or free), the license type shown at checkout (non-exclusive or exclusive) defines what the artist may do with the beat. Exclusive licenses remove the beat from further exclusive sale.',
        'Do not upload content that is illegal, infringing, hateful, or harassing. We may remove content that breaks these rules. If you believe content infringes your rights, contact support@prod4me.com with details so we can review it.',
      ],
    },
    {
      id: 'acceptable-use',
      title: 'Acceptable use',
      body: [
        'You may not use PROD4ME to violate any law; upload malware or attempt to gain unauthorized access; scrape or automate the service in a way that burdens it; bypass payments, fees, or access controls; send spam or harass other users; or interfere with the security or operation of the service.',
        'We may investigate violations and suspend or terminate access, remove content, or report activity to authorities where appropriate.',
      ],
    },
    {
      id: 'payments',
      title: 'Payments, fees, and refunds',
      body: [
        'Payments are processed by Stripe. PROD4ME does not store your full card details. Stripe’s own terms and privacy policy also apply to payments.',
        'Prices are set by producers. Offers expire if they are not answered or paid in time. Paid beats must meet the minimum price shown when a producer sets a price.',
        `PROD4ME charges a platform fee of ${feePercent} on each paid sale. The fee is deducted from the producer’s share of the sale — the artist pays the listed price and nothing more. Free beats carry no fee. The fee that applies to a sale is the fee rate in effect at the moment the sale is made. Changing the fee later does not change past sales, receipts, or payouts. The fee is collected through Stripe Connect as part of the payment.`,
        'Because beat licenses are digital products delivered immediately, all sales are final once the license is purchased and delivered or downloaded. We will consider a refund if you were charged in duplicate, charged without authorization, or unable to receive the licensed files because of a technical delivery failure. Contact support@prod4me.com within 7 days of the charge with the order details. Nothing in this policy limits non-waivable rights you may have under applicable consumer law.',
        'Approved refunds are returned through the original payment method where possible. Chargebacks and disputes are handled under Stripe’s rules. Producers receive payouts through Stripe Connect and must complete Stripe onboarding before receiving paid sales; payouts are subject to Stripe’s availability, identity, and payout rules.',
      ],
    },
    {
      id: 'termination',
      title: 'Ending your use of PROD4ME',
      body: [
        'You may stop using PROD4ME at any time and request deletion of your account (see the Privacy Policy). Licenses already granted to artists continue after a producer leaves.',
        'We may suspend or terminate your account if you violate these terms, create risk, or if required by law. Outstanding payment, license, and refund obligations survive termination.',
      ],
    },
    {
      id: 'disclaimers',
      title: 'Disclaimers and liability',
      body: [
        'PROD4ME is provided “as is” and “as available” without warranties of any kind, to the extent allowed by law. Producers are responsible for the rights to their content; PROD4ME does not guarantee that a producer owns or has cleared every right in a beat or artwork.',
        'To the extent allowed by law, PROD4ME and 444ENT are not liable for indirect, incidental, special, consequential, or punitive damages, or for lost profits, revenue, data, or goodwill arising from your use of the service. Our total liability for any claim relating to the service will not exceed the greater of the amount you paid PROD4ME in the 12 months before the claim or $100 USD. Nothing in these terms excludes liability that cannot be excluded by law.',
        'You agree to indemnify and hold harmless PROD4ME and 444ENT from claims, damages, losses, and reasonable legal fees arising from your content, your violation of these terms, or your violation of another person’s rights.',
      ],
    },
    {
      id: 'governing-law',
      title: 'Governing law and disputes',
      body: [
        'These terms are governed by the laws of the State of Georgia, USA, without regard to conflict-of-law rules. To the extent permitted by law, you and PROD4ME agree to exclusive venue in the state or federal courts located in Georgia, USA.',
        'Before filing a claim, please contact support@prod4me.com so we can try to resolve the issue informally. Nothing in this section prevents either party from seeking urgent injunctive relief or limits non-waivable consumer rights.',
      ],
    },
    {
      id: 'changes',
      title: 'Changes to these terms',
      body: [
        'We may update these terms from time to time. If we make material changes, we will update the Last updated date and provide notice where appropriate. Continued use of PROD4ME after an update means you accept the updated terms.',
      ],
    },
    {
      id: 'general',
      title: 'General',
      body: [
        'If any part of these terms is found unenforceable, the remaining parts remain in effect. Our failure to enforce a provision is not a waiver. These terms and the Privacy Policy are the entire agreement between you and PROD4ME about the service, except for any separate license terms shown at checkout. You may not assign these terms without our consent; we may assign them in connection with a merger, acquisition, or sale of assets.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact',
      body: [
        'Questions about these terms: support@prod4me.com. You can also use our Support page at https://prod4me.com/support.',
      ],
    },
  ]
}

export default async function TermsPage() {
  const feePercent = ((await getFeeBps()) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })
  return (
    <LegalPage
      title="Terms of Service"
      updated="December 23, 2026"
      intro="These Terms of Service govern your use of PROD4ME, a marketplace for producers and artists to share, stream, and license beats."
      sections={sections(feePercent)}
    />
  )
}
