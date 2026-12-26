import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import type Stripe from 'stripe'
import { auth } from '@/lib/auth'
import { requireVerifiedUserStrict } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { publicBeatWhere } from '@/lib/beat-visibility'
import { getStripe, stripeConfigError } from '@/lib/stripe'
import { finalizeCheckoutSession } from '@/lib/finalize'
import {
  expireStaleOffers,
} from '@/lib/offers'
import { getAppUrl } from '@/lib/app-url'
import { acceptsPayments, NOT_ACCEPTING_PAYMENTS, splitPayment } from '@/lib/payouts'
import { getFeeBps } from '@/lib/platform-settings'

const SESSION_PAGE = '/checkout/success'

function bad(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status })
}

function labelFor(licenseType: string) {
  return licenseType === 'EXCLUSIVE' ? 'Exclusive license' : 'Non-exclusive license'
}

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)

  const sessionId = new URL(request.url).searchParams.get('session_id')
  if (!sessionId) return bad('session_id is required')

  const payment = await prisma.payment.findUnique({ where: { stripeSessionId: sessionId } })
  if (!payment || payment.artistId !== session.user.id) {
    return NextResponse.json({ status: null })
  }

  // self-healing poll: if the webhook never arrived (e.g. `stripe listen` died),
  // ask Stripe directly and finalize the same way the webhook would
  if (payment.status === 'PENDING') {
    const stripe = getStripe()
    if (stripe) {
      try {
        const live = await stripe.checkout.sessions.retrieve(sessionId)
        if (live.payment_status === 'paid') {
          await finalizeCheckoutSession(live)
          const fresh = await prisma.payment.findUnique({
            where: { id: payment.id },
            select: { status: true },
          })
          return NextResponse.json({ status: fresh?.status ?? payment.status, selfHealed: true, beatId: payment.beatId })
        }
      } catch (error) {
        console.warn('Checkout status self-heal skipped:', error)
      }
    }
  }

  return NextResponse.json({ status: payment.status, beatId: payment.beatId })
}

export async function POST(request: Request) {
  const verified = await requireVerifiedUserStrict()
  if (verified instanceof NextResponse) return verified
  const session = { user: { id: verified.userId, role: verified.role } }
  if (session.user.role !== 'ARTIST') return bad('Only artists can purchase licenses', 403)

  const stripe = getStripe()
  const configError = stripeConfigError()
  if (!stripe || configError) return bad(configError ?? 'Stripe is not available', 503)

  await expireStaleOffers()

  let body: { beatId?: string; licenseType?: string; offerId?: string }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  // fixed app URL, never the request's Origin header (can be missing/forged)
  const origin = getAppUrl()

  let beatId: string
  let licenseType: 'NON_EXCLUSIVE' | 'EXCLUSIVE'
  let amountCents: number
  let beatTitle: string
  let offerId: string | null = null
  let offerExpiresAt: Date | null = null

  if (body.offerId) {
    const offer = await prisma.offer.findUnique({ include: { beat: true, producer: { select: { suspendedAt: true } } }, where: { id: body.offerId } })
    if (!offer || offer.artistId !== session.user.id) return bad('Offer not found', 404)
    if (offer.status === 'EXPIRED') return bad('This offer has expired', 409)
    if (offer.status !== 'AWAITING_PAYMENT' || offer.agreedAmountCents === null) {
      return bad(`Offer is ${offer.status.toLowerCase()} — nothing to pay yet`, 409)
    }
    if (offer.beat.removedAt || offer.producer.suspendedAt) return bad('This beat is no longer available', 409)
    if (offer.licenseType === 'EXCLUSIVE' && offer.beat.exclusiveSold) {
      await prisma.offer.update({ where: { id: offer.id }, data: { status: 'DECLINED', expiresAt: null } })
      return bad('The exclusive license has already sold', 409)
    }

    const existing = await prisma.license.findFirst({
      where: { beatId: offer.beatId, artistId: session.user.id, licenseType: offer.licenseType },
    })
    if (existing) return bad('You already have this license', 409)

    beatId = offer.beatId
    licenseType = offer.licenseType
    amountCents = offer.agreedAmountCents
    offerId = offer.id
    offerExpiresAt = offer.expiresAt
    beatTitle = offer.beat.title
  } else {
    if (!body.beatId) return bad('beatId is required')
    if (body.licenseType !== 'NON_EXCLUSIVE' && body.licenseType !== 'EXCLUSIVE') {
      return bad('Choose a license type')
    }
    const beat = await prisma.beat.findFirst({ where: { id: body.beatId, ...publicBeatWhere } })
    if (!beat) return bad('Beat not found', 404)
    if (beat.producerId === session.user.id) return bad('You cannot purchase your own beat', 403)

    // double-sale protection at checkout creation
    if (body.licenseType === 'EXCLUSIVE') {
      if (beat.exclusivePriceCents === null) return bad('This beat is not offered as exclusive')
      if (beat.exclusiveSold) return bad('The exclusive license has already sold', 409)
      amountCents = beat.exclusivePriceCents
    } else {
      if (beat.price === 0) return bad('This beat is free — use Get Free', 400)
      amountCents = beat.price * 100
    }
    if (amountCents < 50) return bad('Price must be at least $0.50')

  const existing = await prisma.license.findFirst({
    where: { beatId: beat.id, artistId: session.user.id, licenseType: body.licenseType },
  })
  if (existing) return bad('You already have this license', 409)

  beatId = beat.id
  licenseType = body.licenseType
  beatTitle = beat.title
  offerId = null
  offerExpiresAt = null
  }

  // Prompt 17: the producer is paid through Stripe Connect (destination
  // charge), so they need an active connected account before anyone can pay.
  // Same path for accepted offers: the final paid amount sets the fee.
  const producer = await prisma.beat
    .findUnique({ where: { id: beatId }, select: { producer: { select: { id: true, stripeAccountId: true, payoutsStatus: true } } } })
    .then(row => row?.producer ?? null)
  if (!producer || !acceptsPayments(producer)) return bad(NOT_ACCEPTING_PAYMENTS, 409)
  const destination = producer.stripeAccountId!
  // Prompt 19: the fee rate is locked in now — changing it later never
  // changes this payment's split, receipt or analytics
  const feeBps = await getFeeBps()
  const { applicationFeeCents, producerAmountCents } = splitPayment(amountCents, feeBps)

  // expire any open session for this offer so the artist cannot pay twice
  // expire any open session for this offer (and for this beat+license) so the artist cannot pay twice
  const openPayments = await prisma.payment.findMany({
    where: {
      status: 'PENDING',
      OR: [
        { offerId: offerId ?? undefined },
        { beatId, licenseType, artistId: session.user.id },
      ],
    },
  })
  for (const open of openPayments) {
    try {
      await stripe.checkout.sessions.expire(open.stripeSessionId)
    } catch (error) {
      const code = (error as { code?: string; statusCode?: number }).statusCode
      if (code !== 404) {
        const existingSession = await stripe.checkout.sessions
          .retrieve(open.stripeSessionId)
          .catch(() => null)
        if (existingSession && existingSession.payment_status === 'paid') {
          return bad('A payment for this offer is already processing', 409)
        }
      }
    }
  }
  if (openPayments.length > 0) {
    await prisma.payment.updateMany({
      where: { id: { in: openPayments.map(p => p.id) }, status: 'PENDING' },
      data: { status: 'FAILED' },
    })
  }

  // Stripe requires expires_at to be strictly less than 24h from session
  // creation; leave a 5-minute safety margin so a boundary timestamp is never
  // rejected. Cap at the offer expiry too.
  const nowSec = Math.floor(Date.now() / 1000)
  const in24h = nowSec + 24 * 60 * 60 - 5 * 60
  const offerCap = offerExpiresAt ? Math.floor(offerExpiresAt.getTime() / 1000) + 60 : in24h
  const thirtyMinutes = nowSec + 30 * 60
  const expiresAt = Math.max(Math.min(in24h, offerCap), thirtyMinutes)

  const payment = await prisma.payment.create({
    data: {
      stripeSessionId: `pending_${randomUUID()}`,
      amountCents,
      status: 'PENDING',
      beatId,
      artistId: session.user.id,
      licenseType,
      offerId,
      producerId: producer.id,
      applicationFeeCents,
      producerAmountCents,
      feeBps,
    },
  })

  // Prompt 15: Stripe sends its own receipt in live mode when receipts are on
  // in the Dashboard. The app's receipt email (lib/emails/send.ts) is the main
  // one and is always sent.
  const buyer = await prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true } })

  const metadata = {
    paymentId: payment.id,
    beatId,
    artistId: session.user.id,
    licenseType,
    offerId: offerId ?? '',
  }

  try {
    const checkoutSession = await stripe.checkout.sessions.create(
      {
        // Embedded payment form (Checkout Studio): rendered in an iframe by
        // Stripe.js — see the purchase modal. Requires API version
        // 2026-03-25.dahlia or later (the SDK's pinned version is newer).
        ui_mode: 'form',
        billing_address_collection: 'auto',
        phone_number_collection: { enabled: false },
        // Prompt 20: Link's pre-ticked "save my information" opt-in requires a
        // phone number and blocks card payments; turn the Link wallet off.
        wallet_options: { link: { display: 'never' } },
        automatic_tax: { enabled: false },
        submit_type: 'auto',
        integration_identifier: 'custom_embedded_web_0001',
        // payment_method_collection ('always') applies only to subscription
        // mode — this is a one-time payment, so it is intentionally omitted.
        mode: 'payment',
        payment_intent_data: {
          ...(buyer?.email ? { receipt_email: buyer.email } : {}),
          // Prompt 17: destination charge — Stripe transfers the payment to
          // the producer's connected account and keeps the platform fee
          transfer_data: { destination },
          application_fee_amount: applicationFeeCents,
          metadata,
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'usd',
              unit_amount: amountCents,
              product_data: { name: beatTitle },
            },
          },
        ],
        // The embedded form redirects here after confirmation — the same
        // return page the hosted flow used; {CHECKOUT_SESSION_ID} expands
        // automatically and /checkout/success finalizes the payment.
        return_url: `${origin}${SESSION_PAGE}?session_id={CHECKOUT_SESSION_ID}`,
        client_reference_id: payment.id,
        metadata,
        expires_at: expiresAt,
      },
      { idempotencyKey: `checkout_${payment.id}` }
    )

    await prisma.payment.update({
      where: { id: payment.id },
      data: { stripeSessionId: checkoutSession.id },
    })

    // ui_mode 'form': the client initializes the embedded form from the
    // client secret — no redirect URL exists anymore.
    return NextResponse.json(
      { client_secret: checkoutSession.client_secret, paymentId: payment.id },
      { status: 201 }
    )
  } catch (error) {
    console.error('Checkout session error:', error)
    await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } })
    const message = (error as { message?: string }).message ?? ''
    // A destination account that hasn't finished onboarding can't receive
    // transfers yet — tell the artist what's happening instead of a bare 502.
    if (/no such destination|destination account|capabilities enabled|stripe_transfers/i.test(message)) {
      return bad('The producer is still finishing their payout setup — try again soon.', 409)
    }
    return bad('Could not start checkout', 502)
  }
}

