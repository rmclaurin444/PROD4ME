import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { sendEmail, emailEnabled } from '@/lib/email'
import { normalizeEmail } from '@/lib/normalize-email'

export const dynamic = 'force-dynamic'

const MSG_MIN = 10
const MSG_MAX = 4000
const NAME_MAX = 100
const TOPIC_MAX = 120
/** 6th submission within an hour → 429 (5 allowed). */
const HOURLY_LIMIT = 5
const WINDOW_MS = 60 * 60 * 1000

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * POST /api/support — the support-page contact form. Works for GUESTS (no
 * session) and logged-in users alike.
 *
 * Mirrors /api/feedback: a honeypot "website" field (filled → silent fake
 * 200), a per-user/IP hourly rate limit, and the row is stored BEFORE the
 * notification email so a failed send never loses the message. The request
 * is recorded as a Feedback row with source "SUPPORT"; the sender's name
 * goes in `fromAddress` and the chosen topic is folded into the message.
 */
export async function POST(request: Request) {
  const session = await auth()
  const userId = session?.user?.id ?? null

  let body: { name?: unknown; email?: unknown; topic?: unknown; message?: unknown; website?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  // honeypot: real users never fill the hidden "website" field
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return NextResponse.json({ ok: true })
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, NAME_MAX) : ''
  const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, TOPIC_MAX) : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''

  if (message.length < MSG_MIN || message.length > MSG_MAX) {
    return NextResponse.json(
      { error: `Message must be ${MSG_MIN}–${MSG_MAX} characters` },
      { status: 400 }
    )
  }

  // a reply address is required so support can respond
  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : ''
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email so we can reply' }, { status: 400 })
  }

  // rate limit: per user when logged in, per IP for guests
  const key = userId ? `support:user:${userId}` : `support:ip:${clientIp(request)}`
  const limit = await checkRateLimit(key, HOURLY_LIMIT, WINDOW_MS)
  if (!limit.ok) {
    return NextResponse.json(
      { error: 'Too many requests — please try again in a bit.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    )
  }

  const storedMessage = topic ? `[${topic}]\n\n${message}` : message

  const row = await prisma.feedback.create({
    data: {
      userId,
      email,
      source: 'SUPPORT',
      message: storedMessage,
      fromAddress: name || null,
    },
    select: { id: true },
  })

  // notify support — AFTER the row exists, best-effort, replyTo the sender
  const notify = process.env.SUPPORT_EMAIL?.trim().toLowerCase() || process.env.ADMIN_EMAILS?.split(',')[0]?.trim().toLowerCase()
  if (notify && emailEnabled()) {
    try {
      await sendEmail({
        to: notify,
        subject: `New support request (${row.id})`,
        heading: 'New support request',
        lines: [message],
        rows: [
          ['Name', name || '—'],
          ['Topic', topic || '—'],
          ['From', email],
        ],
        footerHtml: `support request id ${row.id}`,
        replyTo: email,
      })
    } catch (error) {
      // the row is stored — an email failure must not fail the request
      console.error('Support notification email failed:', error)
    }
  }

  return NextResponse.json({ ok: true, id: row.id }, { status: 201 })
}
