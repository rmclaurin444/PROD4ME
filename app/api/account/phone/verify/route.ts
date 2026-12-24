import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import {
  PHONE_MAX_ATTEMPTS,
  checkPhoneVerification,
  devCodeHash,
  phoneEnabled,
  twilioConfigured,
} from '@/lib/sms'

const INCORRECT = 'Incorrect or expired code'
const TOO_MANY = 'Too many attempts — request a new code.'
const NO_VERIFICATION = 'No verification in progress — request a new code.'

function isExpiredTwilioCode(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { status?: unknown; code?: unknown }
  return candidate.status === 404 || candidate.code === 20404
}

/**
 * POST /api/account/phone/verify — { code }
 *
 * Confirms the pending phone number and promotes it to the account. Twilio
 * Verify when configured; otherwise the dev code stored by POST
 * /api/account/phone. Max 5 failed guesses per code; after that a new code is
 * required.
 */
export async function POST(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  if (!phoneEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, phone: true, pendingPhone: true },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!user.pendingPhone) {
    return NextResponse.json({ error: NO_VERIFICATION }, { status: 400 })
  }
  const target = user.pendingPhone

  let body: { code?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'Enter the 6-digit code' }, { status: 400 })
  }

  if (twilioConfigured()) {
    let approved = false
    try {
      approved = await checkPhoneVerification(target, code)
    } catch (error) {
      if (isExpiredTwilioCode(error)) {
        return NextResponse.json({ error: INCORRECT }, { status: 400 })
      }
      console.error('Twilio verification check error:', error)
      return NextResponse.json(
        { error: 'Could not verify code. Try again.' },
        { status: 502 }
      )
    }
    if (!approved) {
      return NextResponse.json({ error: INCORRECT }, { status: 400 })
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          phone: target,
          pendingPhone: null,
          phoneVerifiedAt: new Date(),
        },
      }),
      prisma.verificationToken.updateMany({
        where: { userId: user.id, kind: 'PHONE_VERIFY', usedAt: null },
        data: { usedAt: new Date() },
      }),
    ])
    return NextResponse.json({ ok: true })
  }

  const token = await prisma.verificationToken.findFirst({
    where: {
      userId: user.id,
      kind: 'PHONE_VERIFY',
      target,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true, attempts: true, tokenHash: true },
  })
  if (!token) {
    return NextResponse.json({ error: NO_VERIFICATION }, { status: 400 })
  }
  if (token.attempts >= PHONE_MAX_ATTEMPTS) {
    return NextResponse.json({ error: TOO_MANY }, { status: 429 })
  }

  if (token.tokenHash !== devCodeHash(target, code)) {
    await prisma.verificationToken.update({
      where: { id: token.id },
      data: { attempts: { increment: 1 } },
    })
    return NextResponse.json({ error: INCORRECT }, { status: 400 })
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        phone: target,
        pendingPhone: null,
        phoneVerifiedAt: new Date(),
      },
    }),
    prisma.verificationToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    }),
    prisma.verificationToken.updateMany({
      where: {
        userId: user.id,
        kind: 'PHONE_VERIFY',
        usedAt: null,
        id: { not: token.id },
      },
      data: { usedAt: new Date() },
    }),
  ])

  return NextResponse.json({ ok: true })
}
