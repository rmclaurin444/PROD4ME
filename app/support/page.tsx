import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight, Mail, ShieldCheck, Music2, CreditCard, UserRound, LifeBuoy, LockKeyhole, Zap } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Support',
  description: 'Get help with your PROD4ME account, purchases, licenses, payouts, and privacy requests.',
}

const TOPICS = [
  {
    icon: UserRound,
    title: 'Account and login',
    body: 'Email verification, password resets, username changes, profile settings, and account deletion.',
  },
  {
    icon: Music2,
    title: 'Buying and licenses',
    body: 'Questions about beat licenses, downloads, offers, or accessing a purchase in your library.',
  },
  {
    icon: CreditCard,
    title: 'Payments, refunds, and payouts',
    body: 'Billing questions, duplicate or unauthorized charges, delivery issues, and Stripe Connect producer payouts.',
  },
  {
    icon: LockKeyhole,
    title: 'Privacy and data requests',
    body: 'Access, correction, export, or deletion requests, and questions about how PROD4ME handles your data.',
  },
  {
    icon: ShieldCheck,
    title: 'Safety and abuse',
    body: 'Report infringing content, harassment, fraud, spam, or a security issue.',
  },
  {
    icon: LifeBuoy,
    title: 'Something else',
    body: 'Technical problems, feedback, or anything not listed here — email us and we will point you in the right direction.',
  },
]

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-background px-5 py-12 text-foreground">
      <div className="mx-auto w-full max-w-3xl">
        <Link href="/" className="mb-10 inline-flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md bg-brand text-brand-foreground">
            <Zap size={18} fill="currentColor" />
          </span>
          <span className="text-xl font-black tracking-tighter">
            PROD<span className="text-brand">4</span>ME
          </span>
        </Link>

        <h1 className="text-3xl font-black tracking-tight">Support</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Need help with PROD4ME? Email our support team and we will get back to you. We aim to respond within 1–2 business days.
        </p>

        <section className="mt-8 rounded-3xl border border-border bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground">
                <Mail size={18} />
              </span>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Email support</p>
                <a href="mailto:support@prod4me.com" className="mt-1 inline-flex items-center gap-1 text-lg font-black underline underline-offset-4 hover:text-brand">
                  support@prod4me.com
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </div>
            </div>
            <a
              href="mailto:support@prod4me.com"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-black text-brand-foreground transition hover:opacity-90"
            >
              Email us
            </a>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Include the email address or username on your account, what happened, and any relevant order or beat details. For security, never send your password, full card number, or verification codes by email.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-black">Common topics</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {TOPICS.map(topic => {
              const Icon = topic.icon
              return (
                <div key={topic.title} className="rounded-2xl border border-border bg-surface p-5">
                  <div className="flex items-center gap-2">
                    <Icon size={17} className="shrink-0 text-brand" aria-hidden="true" />
                    <h3 className="text-sm font-black">{topic.title}</h3>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{topic.body}</p>
                </div>
              )
            })}
          </div>
        </section>

        <section className="mt-10 rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-lg font-black">Refunds and billing</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Beat licenses are digital products delivered immediately, so sales are final once delivered or downloaded. If you were charged in duplicate, charged without authorization, or could not receive your files because of a technical delivery failure, email support@prod4me.com within 7 days of the charge with your account email and order details. Approved refunds are returned through the original payment method where possible. See our Terms of Service for full details.
          </p>
        </section>

        <footer className="mt-16 flex flex-wrap gap-4 border-t border-border pt-6 text-xs font-bold text-muted-foreground">
          <Link href="/terms" className="hover:text-foreground">
            Terms of Service
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy Policy
          </Link>
          <Link href="/" className="hover:text-foreground">
            Back to PROD4ME
          </Link>
        </footer>
      </div>
    </main>
  )
}
