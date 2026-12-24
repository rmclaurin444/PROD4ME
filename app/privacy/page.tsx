import type { Metadata } from 'next'
import { LegalPage, type LegalSection } from '@/components/legal/legal-page'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What PROD4ME collects, why, and the choices you have.',
}

const SECTIONS: LegalSection[] = [
  {
    id: 'who-we-are',
    title: 'Who we are',
    body: [
      'PROD4ME is operated by 444ENT (Rahsun McLaurin), Georgia, USA. This Privacy Policy explains how we collect, use, share, and protect personal information when you use PROD4ME.',
      'Questions or privacy requests: support@prod4me.com.',
    ],
  },
  {
    id: 'service',
    title: 'What PROD4ME does',
    body: [
      'PROD4ME is a marketplace where producers and artists share, stream, negotiate, and license beats. This policy explains the information we collect to run the service.',
    ],
  },
  {
    id: 'eligibility',
    title: 'Accounts and eligibility',
    body: [
      'PROD4ME is for people aged 13 and older. We do not knowingly collect information from children under 13. If you believe a child under 13 has an account, contact support@prod4me.com and we will delete it.',
      'If you are under the age of majority where you live, you may only use PROD4ME with the permission of a parent or legal guardian.',
    ],
  },
  {
    id: 'data',
    title: 'Data we collect',
    body: [
      'Account data: your name, username, email address, password (stored only as a secure hash), role (producer or artist), and optionally a phone number, profile picture, banner, and bio.',
      'Content: beats, artwork, playlists, comments, messages, offers, and other content you submit or send.',
      'Usage and engagement data: streams, skips, likes, saves, shares, comments, follows, offers, purchases, and feed activity. We use this to run the feed and recommendations, the weekly leaderboard, and producer insights.',
      'Payment data: payments are handled by Stripe. We receive payment status, amounts, transaction identifiers, and related account information from Stripe, not your full card number. Producers who connect payouts provide identity, bank, and tax information directly to Stripe.',
      'Communications: emails you send to support, transactional email delivery information, and SMS verification status.',
      'Technical data: IP address, device and browser information, server logs, and cookies or local/session storage used to keep you signed in and remember preferences.',
      'Playback protection data: a random playback-session cookie, hashed IP address and browser user-agent, and a log of which preview clips were issued to that session. We use this only for security, leak tracing, and abuse enforcement; raw IP and user-agent values are not stored in this log.',
    ],
  },
  {
    id: 'use',
    title: 'How we use information',
    body: [
      'We use information to provide and secure the service; create and manage accounts; verify email addresses and sign-in; process payments, payouts, licenses, and refunds; run the feed, recommendations, leaderboard, and insights; send transactional emails and SMS; respond to support requests; prevent fraud, abuse, and security incidents; and comply with legal obligations.',
      'Where applicable law requires a legal basis, we rely on performance of a contract, our legitimate interests in operating and improving PROD4ME, legal obligations, and consent where required.',
    ],
  },
  {
    id: 'content',
    title: 'User content and beat licensing',
    body: [
      'Beats, artwork, profile pictures, banners, and public profile details are visible to other users. Messages are visible only to the people in the conversation. Your email address and phone number are never shown to other users.',
    ],
  },
  {
    id: 'payments',
    title: 'Payments through Stripe',
    body: [
      'Checkout is handled by Stripe, which processes your card details under its own privacy policy.',
      'For purchases and producer payouts, we share the information needed with Stripe, including account identifiers, email address, transaction details, and payout status. We do not store full card numbers.',
    ],
  },
  {
    id: 'email-sms',
    title: 'Email and SMS',
    body: [
      'We send transactional emails (email verification, password resets, security notices such as email or password changes, receipts, and support replies) through our email provider, Resend. Incoming email sent to support@prod4me.com is routed through Cloudflare Email Routing to our support inbox.',
      'If you add a phone number, we send a one-time verification code by SMS through Twilio. We do not send marketing SMS.',
    ],
  },
  {
    id: 'sharing',
    title: 'How we share information',
    body: [
      'We share information with service providers that help us run PROD4ME, including Stripe (payments and payouts), Resend (email delivery), Twilio (SMS verification), Cloudflare (email routing and storage/CDN services), and Railway (hosting and database infrastructure).',
      'We may share information when you ask us to, with other users as needed to complete a license or message, when required by law or legal process, to protect rights and safety, or as part of a merger, acquisition, or sale of assets.',
      'We do not sell personal information, and we do not use third-party advertising trackers on PROD4ME.',
    ],
  },
  {
    id: 'cookies',
    title: 'Cookies and local storage',
    body: [
      'We use essential cookies to keep you signed in, protect your account, and maintain a playback-protection session for feed previews. We use browser local/session storage for preferences such as theme choice, feed state, and navigation state. You can clear these through your browser, but some features may stop working.',
    ],
  },
  {
    id: 'retention',
    title: 'Retention and security',
    body: [
      'We keep account information while your account is active and for a reasonable period afterward. Completed licenses, payment records, payout records, and related transaction data may be kept where needed for legal, tax, accounting, fraud-prevention, and chargeback purposes. Logs and support correspondence are kept only as long as needed for operations and security. Playback-protection sessions, rendered previews, and access records expire or are deleted within 90 days.',
      'We use reasonable technical and organizational safeguards, including hashed passwords and encrypted connections. No method of transmission or storage is completely secure.',
    ],
  },
  {
    id: 'rights',
    title: 'Your choices and rights',
    body: [
      'Depending on where you live, you may have the right to access, correct, delete, export, or restrict processing of your personal information, object to certain processing, withdraw consent, or opt out of sale/sharing (we do not sell or share for cross-context behavioral advertising).',
      'You can update account information in Settings or contact support@prod4me.com. We may verify your identity before acting on a request. You may use an authorized agent where the law allows. We will not discriminate against you for exercising your privacy rights.',
      'You can opt out of optional email preferences in Settings or by using the unsubscribe link in an email. Transactional messages such as receipts and security notices may still be sent.',
    ],
  },
  {
    id: 'transfers',
    title: 'International users',
    body: [
      'PROD4ME is operated from the United States. If you use the service from another country, your information may be processed in the United States and other countries where our service providers operate. Where required, we use appropriate safeguards for international transfers.',
    ],
  },
  {
    id: 'children',
    title: 'Children',
    body: [
      'PROD4ME is not directed to children under 13, and we do not knowingly collect personal information from children under 13. If we learn that a child under 13 has provided personal information, we will delete it.',
    ],
  },
  {
    id: 'changes',
    title: 'Changes to this policy',
    body: [
      'We may update this Privacy Policy from time to time. If we make material changes, we will update the Last updated date and provide notice where appropriate. Continued use of PROD4ME after an update means you accept the updated policy.',
    ],
  },
  {
    id: 'contact',
    title: 'Contact',
    body: [
      'Privacy questions, access requests, or deletion requests: support@prod4me.com. You can also use our Support page at https://prod4me.com/support.',
    ],
  },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="December 23, 2026"
      intro="This Privacy Policy explains what information PROD4ME collects, how we use and share it, and the choices and rights you have."
      sections={SECTIONS}
    />
  )
}
