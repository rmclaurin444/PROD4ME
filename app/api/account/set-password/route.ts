import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { EMAIL_TEMPLATES, sendEmail } from '@/lib/email'

/**
 * POST /api/account/set-password — { newPassword }
 *
 * First password for an SSO-only account. No current password exists, so this
 * endpoint is only available while User.password is null; accounts that already
 * have a password must use /api/account/change-password.
 */
export async function POST(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, email: true, password: true },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.password) {
    return NextResponse.json(
      { error: 'A password is already set. Use Change password instead.', code: 'PASSWORD_ALREADY_SET' },
      { status: 409 },
    )
  }

  let body: { newPassword?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (typeof body.newPassword !== 'string' || body.newPassword.length < 8) {
    return NextResponse.json(
      { error: 'New password must be at least 8 characters', code: 'PASSWORD_TOO_SHORT' },
      { status: 400 },
    )
  }

  const hashed = await bcrypt.hash(body.newPassword, 10)
  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashed, passwordChangedAt: new Date() },
  })

  try {
    await sendEmail({ to: user.email, ...EMAIL_TEMPLATES.passwordSet() })
  } catch (error) {
    console.error('Set-password notice error:', error)
  }

  return NextResponse.json({ ok: true })
}
