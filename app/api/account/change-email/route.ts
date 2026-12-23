import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { issueVerificationToken } from '@/lib/verification-token'
import { EMAIL_TEMPLATES, sendEmail } from '@/lib/email'
import { getAppUrl } from '@/lib/app-url'
import { checkEmail, emailCheckMessage } from '@/lib/email-check'
import { normalizeEmail } from '@/lib/normalize-email'

/** POST /api/account/change-email — { newEmail, currentPassword }
 *
 * Sets `pendingEmail` and emails an EMAIL_CHANGE link to the NEW address.
 * The email switches only after that link is clicked (confirm-email-change). */
export async function POST(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, email: true, password: true, pendingEmail: true },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: { newEmail?: unknown; currentPassword?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const newEmail =
    typeof body.newEmail === 'string' ? normalizeEmail(body.newEmail) : ''
  if (!newEmail.includes('@')) {
    return NextResponse.json({ error: 'A valid new email is required' }, { status: 400 })
  }
  if (!user.password) {
    return NextResponse.json(
      { error: 'Set a password before changing your email.', code: 'PASSWORD_REQUIRED' },
      { status: 409 },
    )
  }

  const match = await bcrypt.compare(
    typeof body.currentPassword === 'string' ? body.currentPassword : '',
    user.password
  )
  if (!match) {
    return NextResponse.json({ error: 'Incorrect password' }, { status: 403 })
  }

  if (newEmail === user.email) {
    return NextResponse.json({ error: 'That is already your email' }, { status: 400 })
  }

  if (newEmail === user.email) {
    return NextResponse.json({ error: 'That is already your email' }, { status: 400 })
  }

  // Duplicate check FIRST — definitive and cheap; deliverability advisory runs
  // after (a taken email on a dead domain should say "already exists").
  const existing = await prisma.user.findUnique({ where: { email: newEmail } })
  if (existing) {
    return NextResponse.json(
      { error: 'An account with this email already exists', existingEmail: true },
      { status: 400 }
    )
  }

  // Prompt 15: check the NEW address before sending the confirmation link
  // (also covers the "Wrong email?" fix on /verify-pending, which posts here)
  const emailResult = await checkEmail(newEmail)
  const emailMessage = emailCheckMessage(emailResult)
  if (emailMessage) {
    return NextResponse.json(
      { error: emailMessage, field: 'email', ...(emailResult.suggestion ? { suggestion: emailResult.suggestion } : {}) },
      { status: 400 }
    )
  }

  await prisma.user.update({ where: { id: user.id }, data: { pendingEmail: newEmail } })

  const token = await issueVerificationToken(user.id, 'EMAIL_CHANGE', newEmail, 24 * 60 * 60 * 1000)
  const link = `${getAppUrl()}/verify-email?token=${token}&change=1`

  try {
    await sendEmail({ to: newEmail, ...EMAIL_TEMPLATES.confirmEmailChange(link, newEmail) })
  } catch (error) {
    console.error('Change-email error:', error)
    return NextResponse.json({ error: 'Could not send the confirmation email' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, pendingEmail: newEmail })
}
