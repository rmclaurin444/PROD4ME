import { NextResponse } from 'next/server'
import { randomBytes, createHash } from 'crypto'
import bcrypt from 'bcryptjs'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import {
  PHONE_CODE_TTL_MS,
  PHONE_MAX_SENDS_PER_WINDOW,
  PHONE_RESEND_COOLDOWN_MS,
  PHONE_SEND_WINDOW_MS,
  devCodeHash,
  phoneEnabled,
  startPhoneVerification,
  twilioConfigured,
} from '@/lib/sms'
import { normalizePhone, phoneError } from '@/lib/username'

const INVALID_BODY = 'Invalid request body'
const COULD_NOT_SEND = 'Could not send verification code. Try again.'

function randomTokenHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex')
}

function isDuplicatePhoneError(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false
  }
  const target = error.meta?.target
  const fields = Array.isArray(target) ? target : [String(target ?? '')]
  return fields.some(field => field.includes('Phone') || field.includes('phone'))
}

async function sendLimitResponse(
  userId: string,
  target: string
): Promise<NextResponse | null> {
  const now = Date.now()
  const recent = await prisma.verificationToken.findFirst({
    where: {
      userId,
      kind: 'PHONE_VERIFY',
      target,
      createdAt: { gte: new Date(now - PHONE_RESEND_COOLDOWN_MS) },
    },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
  })
  if (recent) {
    return NextResponse.json(
      { error: 'Please wait a minute before requesting another code.' },
      { status: 429 }
    )
  }

  const count = await prisma.verificationToken.count({
    where: {
      userId,
      kind: 'PHONE_VERIFY',
      target,
      createdAt: { gte: new Date(now - PHONE_SEND_WINDOW_MS) },
    },
  })
  if (count >= PHONE_MAX_SENDS_PER_WINDOW) {
    return NextResponse.json(
      { error: 'Too many verification codes requested. Try again later.' },
      { status: 429 }
    )
  }
  return null
}

/**
 * POST /api/account/phone — { phone, currentPassword } or { resend: true }
 *
 * Starts or resumes verification for a pending phone number. The current
 * verified phone stays untouched until the new code is approved.
 */
export async function POST(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  if (!phoneEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, password: true, phone: true, phoneVerifiedAt: true, pendingPhone: true },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!user.password) {
    return NextResponse.json(
      { error: 'Set a password before changing your phone number.', code: 'PASSWORD_REQUIRED' },
      { status: 409 }
    )
  }

  let body: { phone?: unknown; currentPassword?: unknown; resend?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: INVALID_BODY }, { status: 400 })
  }

  const isResend = body.resend === true
  let phone: string
  if (isResend) {
    if (!user.pendingPhone) {
      return NextResponse.json(
        { error: 'No verification in progress — request a new code.' },
        { status: 400 }
      )
    }
    phone = user.pendingPhone
  } else {
    const match = await bcrypt.compare(
      typeof body.currentPassword === 'string' ? body.currentPassword : '',
      user.password
    )
    if (!match) {
      return NextResponse.json({ error: 'Incorrect password' }, { status: 403 })
    }

    const raw = typeof body.phone === 'string' ? body.phone : ''
    const pErr = phoneError(raw)
    if (pErr) return NextResponse.json({ error: pErr }, { status: 400 })
    const normalized = normalizePhone(raw)
    if (!normalized) {
      return NextResponse.json({ error: 'Enter a valid phone number' }, { status: 400 })
    }
    phone = normalized

    const existing = await prisma.user.findFirst({
      where: {
        id: { not: user.id },
        OR: [{ phone }, { pendingPhone: phone }],
      },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this phone already exists' },
        { status: 400 }
      )
    }
  }

  const limited = await sendLimitResponse(user.id, phone)
  if (limited) return limited

  let devCode: string | undefined
  try {
    const result = await startPhoneVerification(phone)
    devCode = result.devCode
  } catch (error) {
    console.error('Phone verification start error:', error)
    return NextResponse.json({ error: COULD_NOT_SEND }, { status: 502 })
  }

  const expiresAt = new Date(Date.now() + PHONE_CODE_TTL_MS)

  try {
    if (twilioConfigured()) {
      // Twilio owns the code; this row only records the send for app-level
      // cooldown/hourly limits (already used so it is never a dev code).
      const auditToken = {
        userId: user.id,
        kind: 'PHONE_VERIFY',
        tokenHash: randomTokenHash(),
        target: phone,
        expiresAt,
        usedAt: new Date(),
      }
      if (isResend) {
        await prisma.verificationToken.create({ data: auditToken })
      } else {
        await prisma.$transaction([
          prisma.user.update({
            where: { id: user.id },
            data: { pendingPhone: phone },
          }),
          prisma.verificationToken.create({ data: auditToken }),
        ])
      }
      return NextResponse.json({ ok: true, pendingPhone: phone })
    }

    if (!devCode) {
      console.error('Phone verification dev code missing')
      return NextResponse.json({ error: COULD_NOT_SEND }, { status: 502 })
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { pendingPhone: phone },
      }),
      prisma.verificationToken.updateMany({
        where: { userId: user.id, kind: 'PHONE_VERIFY', usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.verificationToken.create({
        data: {
          userId: user.id,
          kind: 'PHONE_VERIFY',
          tokenHash: devCodeHash(phone, devCode),
          target: phone,
          expiresAt,
        },
      }),
    ])

    return NextResponse.json({
      ok: true,
      pendingPhone: phone,
      devCode: process.env.NODE_ENV !== 'production' ? devCode : undefined,
    })
  } catch (error) {
    if (isDuplicatePhoneError(error)) {
      return NextResponse.json(
        { error: 'An account with this phone already exists' },
        { status: 400 }
      )
    }
    console.error('Phone verification persistence error:', error)
    return NextResponse.json({ error: COULD_NOT_SEND }, { status: 502 })
  }
}

/**
 * DELETE /api/account/phone — { currentPassword } removes the phone;
 * { cancelPending: true } cancels an in-progress verification.
 */
export async function DELETE(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed
  if (!phoneEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, password: true, phone: true },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: { currentPassword?: unknown; cancelPending?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: INVALID_BODY }, { status: 400 })
  }

  if (body.cancelPending === true) {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { pendingPhone: null },
      }),
      prisma.verificationToken.updateMany({
        where: { userId: user.id, kind: 'PHONE_VERIFY', usedAt: null },
        data: { usedAt: new Date() },
      }),
    ])
    return NextResponse.json({ ok: true })
  }

  if (!user.password) {
    return NextResponse.json(
      { error: 'Set a password before changing your phone number.', code: 'PASSWORD_REQUIRED' },
      { status: 409 }
    )
  }
  if (!user.phone) {
    return NextResponse.json({ error: 'No phone number on the account' }, { status: 400 })
  }

  const match = await bcrypt.compare(
    typeof body.currentPassword === 'string' ? body.currentPassword : '',
    user.password
  )
  if (!match) {
    return NextResponse.json({ error: 'Incorrect password' }, { status: 403 })
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { phone: null, pendingPhone: null, phoneVerifiedAt: null },
    }),
    prisma.verificationToken.updateMany({
      where: { userId: user.id, kind: 'PHONE_VERIFY', usedAt: null },
      data: { usedAt: new Date() },
    }),
  ])
  return NextResponse.json({ ok: true })
}
