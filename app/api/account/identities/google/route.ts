import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { EMAIL_TEMPLATES, sendEmail } from '@/lib/email'

/**
 * DELETE /api/account/identities/google — disconnect Google sign-in.
 * Blocked when Google is the only way to sign in (no password set).
 */
export async function DELETE() {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: {
      id: true,
      email: true,
      password: true,
      identities: { select: { provider: true } },
    },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const hasGoogle = user.identities.some(identity => identity.provider === 'google')
  if (!hasGoogle) return NextResponse.json({ ok: true })

  const hasOtherIdentity = user.identities.some(identity => identity.provider !== 'google')
  if (!user.password && !hasOtherIdentity) {
    return NextResponse.json(
      {
        error: 'Set a password before disconnecting Google — it is your only sign-in method.',
        code: 'PASSWORD_REQUIRED',
      },
      { status: 409 },
    )
  }

  await prisma.authIdentity.deleteMany({
    where: { userId: user.id, provider: 'google' },
  })

  try {
    await sendEmail({ to: user.email, ...EMAIL_TEMPLATES.googleDisconnected() })
  } catch (error) {
    console.error('Google-disconnect notice error:', error)
  }

  return NextResponse.json({ ok: true })
}
