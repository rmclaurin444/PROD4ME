import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/admin'
import { prisma } from '@/lib/prisma'
import { checkRateLimit } from '@/lib/rate-limit'
import { emailEnabled, emailProviderLabel, sendEmail } from '@/lib/email'

export const dynamic = 'force-dynamic'

/**
 * POST /api/dev/test-email — admin only, available in every environment
 * (Prompt 16). Sends a short test message to the logged-in admin's own
 * address through the configured provider (Resend or FreeResend) and reports
 * the result. Never logs the address or the API key.
 */
export async function POST() {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!isAdmin(session.user.email)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { ok: allowed, retryAfterSec } = await checkRateLimit(`testemail:${userId}`, 5, 10 * 60_000)
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many test emails. Try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
    )
  }

  // Current address from the database (the session copy can be stale)
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
  if (!user?.email) {
    return NextResponse.json({ error: 'Your account has no email address' }, { status: 400 })
  }

  const provider = emailProviderLabel()
  const providerName = provider === 'freeresend' ? 'FreeResend' : 'Resend'
  try {
    const { sent } = await sendEmail({
      to: user.email,
      subject: 'PROD4ME test email',
      heading: 'Test email',
      lines: [
        `This is a test message from the PROD4ME admin panel, sent through ${providerName}.`,
        `Sent at ${new Date().toISOString()}.`,
      ],
    })
    return NextResponse.json({
      sent,
      provider,
      message: sent
        ? `Sent through ${providerName} to your admin email.`
        : emailEnabled()
          ? 'Not sent.'
          : 'Email is not configured (no RESEND_API_KEY) — the message was printed to the server console.',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Send failed'
    console.error(`[test-email] ${providerName} send failed: ${message}`)
    return NextResponse.json({ sent: false, provider, error: message }, { status: 502 })
  }
}
