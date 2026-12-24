import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { dollarsToCents } from '@/lib/offers'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { acceptsPayments, SET_UP_PAYOUTS_FIRST } from '@/lib/payouts'
import { getMinPaidPriceCents, meetsMinPaidPrice, paidPriceTooLowError } from '@/lib/platform-settings'
import { BUCKET_ARTWORK, BUCKET_AUDIO, deleteObject, keyBelongsTo } from '@/lib/storage'
import { getBeat } from '@/lib/beats'

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const beat = await getBeat(id)
  if (!beat) return bad('Beat not found', 404)
  return NextResponse.json({ beat })
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers can edit beats', 403)

  const { id } = await ctx.params

  let body: { price?: unknown; exclusivePrice?: unknown }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  const beat = await prisma.beat.findUnique({ where: { id } })
  if (!beat) return bad('Beat not found', 404)
  if (beat.producerId !== session.user.id) return bad('You can only edit your own beats', 403)

  const price = body.price === undefined ? beat.price : Number(body.price)
  if (
    body.price !== undefined &&
    (typeof body.price !== 'number' || !Number.isFinite(price) || price < 0 || price > MAX_PRICE_DOLLARS)
  ) {
    return bad(`Price must be between 0 and ${MAX_PRICE_DOLLARS}`)
  }
  // Prompt 19: free ($0) stays allowed; anything paid must meet the minimum.
  // Only enforced when the producer is actually setting the price — existing
  // beats priced under the minimum keep working until it's edited.
  const minPaidPriceCents = await getMinPaidPriceCents()
  if (body.price !== undefined && price > 0 && !meetsMinPaidPrice(Math.round(price * 100), minPaidPriceCents)) {
    return bad(paidPriceTooLowError(minPaidPriceCents))
  }

  let exclusivePriceCents: number | null
  if (body.exclusivePrice === undefined) {
    exclusivePriceCents = beat.exclusivePriceCents
  } else if (body.exclusivePrice === null || body.exclusivePrice === '') {
    exclusivePriceCents = null
  } else {
    const exclusive = Number(body.exclusivePrice)
    if (!Number.isFinite(exclusive) || !meetsMinPaidPrice(Math.round(exclusive * 100), minPaidPriceCents)) {
      return bad(paidPriceTooLowError(minPaidPriceCents))
    }
    if (exclusive > MAX_PRICE_DOLLARS) {
      return bad(`Exclusive price must be at most $${MAX_PRICE_DOLLARS}`)
    }
    if (exclusive <= price) {
      return bad('Exclusive price must be greater than the non-exclusive price')
    }
    exclusivePriceCents = dollarsToCents(exclusive)
  }

  if (beat.exclusiveSold && exclusivePriceCents !== beat.exclusivePriceCents) {
    return bad('Exclusive price cannot be changed once the exclusive has sold', 409)
  }

  // Prompt 17: setting a paid price needs active payouts. Making a beat free
  // (or leaving an existing price untouched) is always allowed.
  const setsPaidPrice =
    (body.price !== undefined && price > 0) ||
    (body.exclusivePrice !== undefined && exclusivePriceCents !== null)
  if (setsPaidPrice) {
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { stripeAccountId: true, payoutsStatus: true },
    })
    if (!me || !acceptsPayments(me)) {
      return NextResponse.json({ error: SET_UP_PAYOUTS_FIRST, code: 'PAYOUTS_REQUIRED' }, { status: 409 })
    }
  }

  const updated = await prisma.beat.update({
    where: { id },
    data: { price, exclusivePriceCents },
  })
  return NextResponse.json({ beat: updated })
}

/**
 * DELETE /api/beats/[id] — owner-only, hard delete.
 *
 * Guard rails:
 *  - Beats with licenses or payments can NOT be deleted: the cascades would
 *    erase the buyer's license and the sale's payment/receipt history.
 *  - R2 objects (audio in the private bucket, artwork in the public bucket)
 *    are deleted best-effort AFTER the DB delete succeeds — keys that don't
 *    belong to this producer are never touched, and a failed R2 delete is
 *    logged, not fatal.
 */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers can delete beats', 403)

  const { id } = await ctx.params
  const beat = await prisma.beat.findUnique({
    where: { id },
    select: {
      producerId: true,
      audioKey: true,
      artKey: true,
      exclusiveSold: true,
      _count: { select: { licenses: true, payments: true } },
    },
  })
  if (!beat) return bad('Beat not found', 404)
  if (beat.producerId !== session.user.id) return bad('You can only delete your own beats', 403)
  if (beat._count.licenses > 0 || beat._count.payments > 0 || beat.exclusiveSold) {
    return bad(
      'This beat has been sold or licensed — deletion is disabled to protect purchase history',
      409
    )
  }

  await prisma.beat.delete({ where: { id } })

  for (const [bucket, key, prefix] of [
    [BUCKET_AUDIO, beat.audioKey, 'audio'],
    ...(beat.artKey ? [[BUCKET_ARTWORK, beat.artKey, 'artwork'] as const] : []),
  ] as Array<[string, string, string]>) {
    // only keys this producer could have minted — never touch other users' objects
    if (!keyBelongsTo(key, prefix, session.user.id)) continue
    try {
      await deleteObject({ bucket, key })
    } catch (error) {
      console.error(`Could not delete ${bucket}/${key} after beat deletion:`, error)
    }
  }

  return NextResponse.json({ ok: true })
}

