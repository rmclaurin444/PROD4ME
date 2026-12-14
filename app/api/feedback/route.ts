import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { sendEmail, emailEnabled } from '@/lib/email'
import { normalizeEmail } from '@/lib/normalize-email'

export const dynamic = 'force-dynamic'

const MIN_LENGTH = 10
const MAX_LENGTH = 2000
/** Spec: the 6th submission within an hour gets 429 (5 allowed). */
const HOURLY_LIMIT = 5
const WINDOW_MS = 60 * 60 * 1000

/**
 * POST /api/feedback — the in-app feedback form. Works for GUESTS (no
 * session) and logged-in users alike.
 *
 * Bot defense: a honeypot field ("website") that must stay empty — filled
 * honeypots get a fake-200 with no row and no email, silently.
 * Rate limit: 6th submission in an hour per user (or IP for guests) → 429.
 * Ordering: the Feedback row is created BEFORE the admin email, so a failed
 * email send never loses the message.
 */
export async function POST(request: Request) {
  const session = await auth()
  const userId = session?.user?.id ?? null

  let body: { message?: unknown; email?: unknown; website?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  // honeypot: real users never fill the "website" field (it's visually hidden)
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return NextResponse.json({ ok: true })
  }

  const message = typeof body.message === 'string' ? body.message.trim() : ''
  if (message.length < MIN_LENGTH || message.length > MAX_LENGTH) {
    return NextResponse.json(
      { error: `Feedback must be ${MIN_LENGTH}–${MAX_LENGTH} characters` },
      { status: 400 }
    )
  }

  const guestEmail = typeof body.email === 'string' ? normalizeEmail(body.email) : ''
  const email = userId ? session?.user?.email || guestEmail || null : guestEmail || null

  // rate limit: per user when logged in, per IP for guests
  const key = userId ? `feedback:user:${userId}` : `feedback:ip:${clientIp(request)}`
  const limit = await checkRateLimit(key, HOURLY_LIMIT, WINDOW_MS)
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'Too much feedback! Try again in a bit.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  const row = await prisma.feedback.create({
    data: { userId, email: email && email.includes('@') ? email : null, source: 'APP', message },
    select: { id: true },
  })

  // admin notification — AFTER the row exists, best-effort, replyTo the sender
  const notify = process.env.ADMIN_EMAILS?.split(',')[0]?.trim().toLowerCase()
  if (notify && email && emailEnabled()) {
    try {
      await sendEmail({
        to: notify,
        subject: `New feedback (${row.id})`,
        heading: 'New feedback received',
        lines: [message],
        footerHtml: `From ${email.replace(/</g, '&lt;')} · feedback id ${row.id}`,
        replyTo: email,
      })
    } catch (error) {
      // the row is stored — an email failure must not fail the request
      console.error('Feedback notification email failed:', error)
    }
  }

  return NextResponse.json({ ok: true, id: row.id }, { status: 201 })
}
