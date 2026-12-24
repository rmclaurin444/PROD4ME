'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { dollarsToCents, formatMoney, MIN_PURCHASE_CENTS } from '@/lib/money'
import { trackEvent } from '@/lib/recommendations/track'
import type { ShapedBeat } from '@/lib/beats'
import { StripeTestNotice } from '@/components/app/stripe-test-notice'
import { useDialogFocus } from '@/components/app/use-dialog-focus'

// ─── Embedded Stripe Checkout (ui_mode: 'form') ───────────────────────────────
// Stripe.js is loaded once from the CDN in app/layout.tsx — never bundled or
// self-hosted (PCI). The server (POST /api/checkout) returns a client_secret;
// initCheckoutFormSdk renders the Stripe-hosted payment form in an iframe and
// confirms the payment; on success Stripe redirects to /checkout/success.
type StripeForm = {
  mount(target: HTMLElement | string): void
  on(event: 'confirm', handler: (event: unknown) => void): void
}

type CheckoutFormSdk = {
  createForm(options: { layout: string }): StripeForm
  loadActions(): Promise<
    | { type: 'success'; actions: { confirm(input: { formConfirmEvent: unknown }): Promise<void> } }
    | { type: string; actions?: undefined }
  >
}

type StripeCtor = (publishableKey: string) => {
  initCheckoutFormSdk(options: { clientSecret: string; appearance: unknown }): Promise<CheckoutFormSdk>
}

declare global {
  interface Window {
    Stripe?: StripeCtor
  }
}

/** Stripe.js is loaded after hydration (next/script) — wait briefly for it. */
async function waitForStripeJs(): Promise<StripeCtor> {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (window.Stripe) return window.Stripe
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('Stripe.js failed to load')
}

/** Checkout Studio appearance, derived from the app's active colour mode. */
function checkoutAppearance() {
  const dark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  return {
    theme: dark ? 'night' : 'stripe',
    labels: 'auto',
    inputs: 'spaced',
    variables: {
      borderRadius: '4px',
      colorBackground: dark ? '#0f0f0f' : '#ffffff',
      colorDanger: dark ? '#fca5a5' : '#df1b41',
      colorPrimary: '#0570de',
      colorSuccess: dark ? '#4ade80' : '#00c853',
      colorText: dark ? '#ffffff' : '#30313d',
      fontFamily: 'default',
      fontSizeBase: '16px',
      spacingUnit: '4px',
    },
  }
}

export type PurchaseMode = 'buy' | 'offer'

/** Shown wherever Buy / Make offer are disabled (Prompt 17). */
export const NOT_ACCEPTING_PAYMENTS_NOTE = "This producer isn't accepting payments yet."

type LicenseType = 'NON_EXCLUSIVE' | 'EXCLUSIVE'

const LICENSE_LABEL: Record<LicenseType, string> = {
  NON_EXCLUSIVE: 'Non-exclusive',
  EXCLUSIVE: 'Exclusive',
}

function listingCents(beat: ShapedBeat, licenseType: LicenseType): number | null {
  if (licenseType === 'EXCLUSIVE') return beat.exclusivePriceCents
  return dollarsToCents(beat.price)
}

export function PurchaseModal({
  beat,
  mode: initialMode,
  owned,
  onClose,
  onObtained,
}: {
  beat: ShapedBeat
  mode: PurchaseMode
  owned: LicenseType[]
  onClose: () => void
  onObtained: (licenseType: LicenseType) => void
}) {
  const [mode, setMode] = useState<PurchaseMode>(initialMode)
  const [licenseType, setLicenseType] = useState<LicenseType>('NON_EXCLUSIVE')
  const [amount, setAmount] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorText, setErrorText] = useState('')
  const [info, setInfo] = useState('')

  // Embedded checkout state: the Stripe-hosted form replaces the "Pay with
  // card" button once the client secret arrives.
  const [paymentSdk, setPaymentSdk] = useState<CheckoutFormSdk | null>(null)
  const formRef = useRef<HTMLDivElement | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)

  // Keep the page behind the dialog still and scroll only the dialog card.
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  const exclusiveOffered = beat.exclusivePriceCents !== null && !beat.exclusiveSold
  const licenseOwned = owned.includes(licenseType)
  // Prompt 17: paid licenses need the producer's Stripe payouts (the server
  // checks too); free claims are unaffected
  const paymentsBlocked = beat.producerAcceptsPayments === false

  const options = useMemo(() => {
    const opts: LicenseType[] = ['NON_EXCLUSIVE']
    if (exclusiveOffered) opts.push('EXCLUSIVE')
    return opts
  }, [exclusiveOffered])

  const listing = listingCents(beat, licenseType)

  const offerError = useMemo(() => {
    if (!amount.trim()) return ''
    const value = Number(amount)
    if (!Number.isFinite(value)) return 'Must be a number'
    const cents = dollarsToCents(value)
    if (cents < MIN_PURCHASE_CENTS) return 'Minimum $0.50'
    if (listing !== null && cents > listing) {
      return `Cannot exceed the listing price (${formatMoney(listing)})`
    }
    return ''
  }, [amount, listing])

  async function buyNow() {
    setBusy(true)
    setErrorText('')
    setPaymentSdk(null)
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ beatId: beat.id, licenseType }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not start checkout')
      // Embedded form: initialize the Checkout Form SDK from the client
      // secret. On confirm, Stripe redirects to /checkout/success.
      const StripeJs = await waitForStripeJs()
      const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
      if (!publishableKey) throw new Error('Stripe publishable key is not configured')
      const stripe = StripeJs(publishableKey)
      const sdk = await stripe.initCheckoutFormSdk({
        clientSecret: data.client_secret,
        appearance: checkoutAppearance(),
      })
      setPaymentSdk(sdk)
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not start checkout')
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!info) return
    // Free claims disable the trigger that opened the dialog; keep keyboard
    // focus on the confirmation instead of dropping it to the document.
    dialogRef.current
      ?.querySelector<HTMLElement>('[role="status"]')
      ?.focus({ preventScroll: true })
  }, [info])

  // Mount the payment form once the SDK is initialized, and wire the confirm
  // event to the Stripe-hosted actions.
  useEffect(() => {
    if (!paymentSdk || !formRef.current) return
    let disposed = false
    const form = paymentSdk.createForm({ layout: 'expanded' })
    form.mount(formRef.current)
    void paymentSdk.loadActions().then(loadActionsResult => {
      if (disposed) return
      const actions = loadActionsResult.type === 'success' ? loadActionsResult.actions : null
      if (!actions) return
      form.on('confirm', async event => {
        try {
          await actions.confirm({ formConfirmEvent: event })
          // On success Stripe redirects to return_url (/checkout/success).
        } catch (error) {
          console.error('Payment confirmation error:', error)
        }
      })
    })
    return () => {
      disposed = true
    }
  }, [paymentSdk])

  async function getFree() {
    setBusy(true)
    setErrorText('')
    try {
      const res = await fetch('/api/licenses/free', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ beatId: beat.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not claim license')
      // engagement: BUY is recorded server-side at the grant itself now
      setInfo('Added to your library.')
      onObtained('NON_EXCLUSIVE')
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not claim license')
    } finally {
      setBusy(false)
    }
  }

  async function sendOffer() {
    if (offerError) return
    setBusy(true)
    setErrorText('')
    try {
      const res = await fetch('/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          beatId: beat.id,
          licenseType,
          amount: Number(amount),
          message: message.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send offer')
      trackEvent(beat.id, 'OFFER')
      setInfo('Offer sent — the producer has 48h to respond.')
      setMessage('')
      setAmount('')
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not send offer')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Purchase options"
      className="fixed inset-0 z-50 grid place-items-center bg-scrim p-5"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="max-h-[calc(100dvh-2.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-3xl border border-border bg-surface p-6 outline-none"
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand">Purchase options</p>
            <h2 className="mt-1 text-2xl font-black">{beat.title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>

        {beat.price === 0 && licenseType === 'NON_EXCLUSIVE' ? (
          <div className="mt-6">
            <p className="text-sm font-semibold">This beat is free — claim it and it lands in your library.</p>
            <p className="mt-1 text-sm text-muted-foreground">No payment needed.</p>
            <Button
              onClick={getFree}
              disabled={busy || owned.includes('NON_EXCLUSIVE')}
              className="mt-4 w-full bg-brand font-black text-brand-foreground disabled:opacity-50"
            >
              {busy ? <Loader2 className="mr-2 animate-spin" size={16} /> : null}
              {owned.includes('NON_EXCLUSIVE') ? 'In your library' : 'Get Free'}
            </Button>
            {exclusiveOffered && (
              <button
                onClick={() => {
                  setErrorText('')
                  setMode('buy')
                }}
                className="mt-2 w-full rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground"
              >
                Or check out the exclusive license below
              </button>
            )}
          </div>
        ) : null}

        {beat.price > 0 && (
          <>
            <div className="mt-6">
              <p className="mb-2 text-xs font-bold text-muted-foreground">License type</p>
              <div className="flex flex-col gap-2">
                {options
                  .filter(type => !(type === 'NON_EXCLUSIVE' && beat.price === 0) || true)
                  .filter(type => !(type === 'EXCLUSIVE' && !exclusiveOffered))
                  .map(type => {
                    const cents = listingCents(beat, type)
                    const isActive = licenseType === type
                    return (
                      <button
                        key={type}
                        onClick={() => {
                          setLicenseType(type)
                          setErrorText('')
                        }}
                        aria-pressed={isActive}
                        className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                          isActive ? 'border-brand/60 bg-brand/[.08]' : 'border-border bg-surface'
                        }`}
                      >
                        <span>
                          <span className="block text-sm font-black">{LICENSE_LABEL[type]}</span>
                          <span className={`text-xs ${owned.includes(type) ? 'text-brand' : 'text-muted-foreground'}`}>
                            {owned.includes(type) ? 'In your library' : 'One-time license'}
                          </span>
                        </span>
                        <span className="text-sm font-black">{formatMoney(cents ?? 0)}</span>
                      </button>
                    )
                  })}
              </div>
            </div>

            {paymentsBlocked && (
              <p className="mt-5 rounded-2xl border border-border bg-surface-2 p-3 text-sm font-semibold text-muted-foreground">
                {NOT_ACCEPTING_PAYMENTS_NOTE}
              </p>
            )}

            {mode === 'buy' ? (
              <div className="mt-5 rounded-2xl border border-border bg-surface p-4">
                <p className="text-xs font-bold uppercase tracking-widest text-brand">Confirm purchase</p>
                {paymentSdk ? (
                  <>
                    <div className="mt-3" ref={formRef} />
                    <p className="mt-3 text-xs text-muted-foreground">
                      You&apos;ll return here to finish after payment.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mt-3 flex justify-between text-sm">
                      <span className="text-muted-foreground">{LICENSE_LABEL[licenseType]} license</span>
                      <span className="font-black">{listing !== null ? formatMoney(listing) : '—'}</span>
                    </div>
                    <StripeTestNotice className="mt-3" />
                    <Button
                      onClick={buyNow}
                      disabled={busy || listing === null || licenseOwned || paymentsBlocked}
                      className="mt-4 w-full bg-brand font-black text-brand-foreground disabled:opacity-50"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="mr-2 animate-spin" size={16} /> Opening checkout…
                        </>
                      ) : licenseOwned ? (
                        'Already licensed'
                      ) : (
                        'Pay with card'
                      )}
                    </Button>
                  </>
                )}
                <button
                  onClick={() => {
                    setPaymentSdk(null)
                    setErrorText('')
                    setMode('offer')
                  }}
                  disabled={busy}
                  className="mt-2 w-full rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-50"
                >
                  Make an offer instead
                </button>
              </div>
            ) : (
              <div className="mt-5 flex flex-col gap-2">
                <label className="text-xs font-bold text-muted-foreground">
                  Your offer ({LICENSE_LABEL[licenseType].toLowerCase()})
                  <input
                    value={amount}
                    onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                    className="input mt-2"
                    placeholder={listing !== null ? `up to ${(listing / 100).toFixed(2)}` : '0.00'}
                    inputMode="decimal"
                    disabled={busy}
                  />
                </label>
                {offerError ? <p className="text-xs font-semibold text-error">{offerError}</p> : null}
                <label className="text-xs font-bold text-muted-foreground">
                  Message to the producer (optional)
                  <textarea
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    className="input mt-2 min-h-20 resize-y"
                    placeholder="Why should they accept?"
                    disabled={busy}
                  />
                </label>
                <Button
                  onClick={sendOffer}
                  disabled={busy || !amount || !!offerError || paymentsBlocked}
                  className="bg-brand font-black text-brand-foreground disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <Loader2 className="mr-2 animate-spin" size={16} /> Sending…
                    </>
                  ) : (
                    'Send offer'
                  )}
                </Button>
                <button
                  onClick={() => {
                    setErrorText('')
                    setMode('buy')
                  }}
                  disabled={busy}
                  className="w-full rounded-xl px-4 py-2 text-xs font-bold text-muted-foreground disabled:opacity-50"
                >
                  Buy at listing price instead
                </button>
              </div>
            )}
          </>
        )}

        {errorText ? (
          <p role="alert" className="mt-4 text-sm font-semibold text-error">
            {errorText}
          </p>
        ) : null}
        {info ? (
          <p
            role="status"
            tabIndex={-1}
            className="mt-4 text-sm font-semibold text-brand outline-none"
          >
            {info}
          </p>
        ) : null}
      </div>
    </div>
  )
}
