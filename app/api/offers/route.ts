import { NextResponse } from 'next/server'
import { requireVerifiedUser, requireVerifiedUserStrict } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { publicBeatWhere } from '@/lib/beat-visibility'
import { beatInclude } from '@/lib/beats'
import {
  dollarsToCents,
  isStripeSafeAmount,
  newOfferExpiry,
  shapeOffer,
} from '@/lib/offers'
import { enqueueEmailJob } from '@/lib/jobs/queue'
import { acceptsPayments, NOT_ACCEPTING_PAYMENTS } from '@/lib/payouts'
import { getMinPaidPriceCents, meetsMinPaidPrice, offerTooLowError } from '@/lib/platform-settings'
import { sendOfferEmail } from '@/lib/emails/send'

export async function GET() {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  const role = verified.role
  if (role !== 'ARTIST' && role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const offers = await prisma.offer.findMany({
    where: role === 'PRODUCER' ? { producerId: verified.userId } : { artistId: verified.userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { beat: true, artist: true, producer: true },
  })

  return NextResponse.json({ offers: offers.map(shapeOffer) })
}

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

export async function POST(request: Request) {
  // Prompt: purchase funnel — unverified accounts can browse but not transact
  const verified = await requireVerifiedUserStrict()
  if (verified instanceof NextResponse) return verified
  const session = { user: { id: verified.userId, role: verified.role } }
  if (session.user.role !== 'ARTIST') return bad('Only artists can make offers', 403)

  let body: { beatId?: string; licenseType?: string; amount?: unknown; message?: unknown }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  const { beatId, licenseType, message } = body
  if (!beatId) return bad('beatId is required')
  if (licenseType !== 'NON_EXCLUSIVE' && licenseType !== 'EXCLUSIVE') {
    return bad('Choose a license type')
  }

  const amount = Number(body.amount)
  if (typeof body.amount !== 'number' || !Number.isFinite(amount)) {
    return bad('Offer must be a number')
  }
  const amountCents = dollarsToCents(amount)
  if (!isStripeSafeAmount(amountCents)) {
    return bad('Offer must be at least $0.50')
  }
  // Prompt 19: offers on paid beats must meet the minimum paid price
  const minPaidPriceCents = await getMinPaidPriceCents()
  if (!meetsMinPaidPrice(amountCents, minPaidPriceCents)) {
    return bad(offerTooLowError(minPaidPriceCents))
  }

  const beat = await prisma.beat.findFirst({ include: beatInclude, where: { id: beatId, ...publicBeatWhere } })
  if (!beat) return bad('Beat not found', 404)
  if (beat.producerId === session.user.id) {
    return bad('You cannot make offers on your own beat', 403)
  }
  // Prompt 17: offers end in a payment, which needs the producer's payouts
  const producerPayouts = await prisma.user.findUnique({
    where: { id: beat.producerId },
    select: { stripeAccountId: true, payoutsStatus: true },
  })
  if (!producerPayouts || !acceptsPayments(producerPayouts)) return bad(NOT_ACCEPTING_PAYMENTS, 409)

  const listingPriceCents =
    licenseType === 'EXCLUSIVE' ? beat.exclusivePriceCents : dollarsToCents(beat.price)
  if (listingPriceCents === null) {
    return bad('This beat is not offered as exclusive')
  }
  if (licenseType === 'EXCLUSIVE' && beat.exclusiveSold) {
    return bad('The exclusive license has already sold', 409)
  }
  if (licenseType === 'NON_EXCLUSIVE' && amountCents > listingPriceCents) {
    return bad(`Offer cannot exceed the listing price ($${beat.price})`)
  }
  if (licenseType === 'EXCLUSIVE' && amountCents > listingPriceCents) {
    return bad(`Offer cannot exceed the exclusive price ($${(listingPriceCents / 100).toFixed(2)})`)
  }

  try {
    const offer = await prisma.offer.create({
      data: {
        beatId,
        artistId: session.user.id,
        producerId: beat.producerId,
        licenseType,
        listingPriceCents,
        amountCents,
        message: typeof message === 'string' ? message.trim().slice(0, 500) || null : null,
        status: 'PENDING',
        expiresAt: newOfferExpiry(),
      },
      include: { beat: true, artist: true, producer: true },
    })
    // Prompt 15: "new offer" email to the producer, persisted in the job queue
    await enqueueEmailJob({ type: 'offer', event: 'NEW', offerId: offer.id }).catch(error =>
      console.error('Offer email enqueue failed:', error),
    )
    return NextResponse.json({ offer: shapeOffer(offer) }, { status: 201 })
  } catch (error) {
    console.error('Offer create error:', error)
    return bad('Could not create offer', 500)
  }
}

