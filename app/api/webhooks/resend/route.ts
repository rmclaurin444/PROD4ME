import { NextResponse } from 'next/server'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { bareAddress } from '@/lib/env'

export const dynamic = 'force-dynamic'

/**
 * POST /api/webhooks/resend — Resend inbound email (replies to the feedback
 * notification's replyTo). Rows are created with source EMAIL.
 *
 * Verification: Resend signs webhooks with svix — the signature covers
 * `${svix-id}.${svix-timestamp}.${rawBody}` as HMAC-SHA256/base64 of the
 * `whsec_…` secret (RESEND_WEBHOOK_SECRET). Unsigned or tampered requests
 * are rejected with 401.
 *
 * Dedupe: the svix id (also the Resend email_id) is stored on the row — a
 * UNIQUE constraint makes redeliveries a no-op.
 * Own-domain mail (anything from @prod4me.com / the EMAIL_FROM address) is
 * ignored — the platform must not create feedback from its own replies.
 */
function verifySvixSignature(headers: Headers, rawBody: string, secret: string): boolean {
  const id = headers.get('svix-id')
  const timestamp = headers.get('svix-timestamp')
  const signatureHeader = headers.get('svix-signature')
  if (!id || !timestamp || !signatureHeader) return false

  const secretBytes = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', secretBytes)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64')

  // format: "v1,<sig1> v1,<sig2> …"
  const signatures = signatureHeader.split(' ').map(part => part.split(',')[1] ?? '')
  return signatures.some(sig => {
    const provided = Buffer.from(sig)
    const wanted = Buffer.from(expected)
    return provided.length === wanted.length && timingSafeEqual(provided, wanted)
  })
}

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Webhook is not configured' }, { status: 503 })
  }

  const rawBody = await request.text()
  const valid = verifySvixSignature(request.headers, rawBody, secret)
  if (!valid) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let payload: {
    type?: string
    data?: {
      email_id?: string
      from?: string
      subject?: string
      text?: string
      html?: string
    }
  }
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  // only inbound email events carry message content
  if (payload.type && payload.type !== 'email.received') {
    return NextResponse.json({ ok: true, ignored: payload.type })
  }

  const from = payload.data?.from ?? ''
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.split(' ').pop() ?? ''
  const ownDomain = bareAddress(process.env.EMAIL_FROM || '')?.split('@')[1] ?? 'prod4me.com'

  // emails from the platform's own domain are replies we sent — ignore them
  if (address.toLowerCase().endsWith(`@${ownDomain.toLowerCase()}`)) {
    return NextResponse.json({ ok: true, ignored: 'own domain' })
  }

  const text =
    payload.data?.text?.trim() ||
    payload.data?.html?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() ||
    '(empty)'
  const subject = payload.data?.subject?.trim() || '(no subject)'

  try {
    const row = await prisma.feedback.create({
      data: {
        source: 'EMAIL',
        email: address.includes('@') ? address : null,
        fromAddress: from || null,
        message: `[${subject}]\n\n${text}`.slice(0, 4000),
        emailId: payload.data?.email_id ?? null,
      },
      select: { id: true },
    })
    return NextResponse.json({ ok: true, id: row.id })
  } catch (error) {
    // unique constraint on emailId = the webhook was redelivered — not an error
    const code = (error as { code?: string }).code
    if (code === 'P2002') {
      return NextResponse.json({ ok: true, duplicate: true })
    }
    console.error('Resend inbound webhook failed:', error)
    return NextResponse.json({ error: 'Could not store feedback' }, { status: 500 })
  }
}
