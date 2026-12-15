import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { checkEmail, emailCheckMessage } from '@/lib/email-check'
import { checkRateLimit, clientIp } from '@/lib/rate-limit'
import { normalizeEmail } from '@/lib/normalize-email'

export const dynamic = 'force-dynamic'

/**
 * GET /api/auth/email-check?email= — on-blur check for the signup and
 * change-email forms. The browser never calls the validator directly. Public
 * (signup is logged out), rate-limited to 20 per minute per IP. Advisory only:
 * register / change-email re-check on submit.
 *
 * 200 { ok, reason?, message?, suggestion? }
 */
export async function GET(request: Request) {
  const { ok: allowed, retryAfterSec } = await checkRateLimit(`emailcheck:${clientIp(request)}`, 20, 60_000)
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many checks. Try again in a moment.' },
      { status: 429, headers: { 'Retry-After': String(retryAfterSec) } }
    )
  }

  const email = normalizeEmail(new URL(request.url).searchParams.get('email') ?? '')
  if (!email || email.length > 254) {
    return NextResponse.json({ error: 'email is required' }, { status: 400 })
  }

  // Duplicate check FIRST (definitive + cheap): on-blur feedback on the first
  // signup step, so the user learns the email is taken before finishing the
  // flow. Deliverability stays advisory and re-checked on submit.
  const taken = Boolean(await prisma.user.findUnique({ where: { email }, select: { id: true } }))
  if (taken) {
    return NextResponse.json(
      { ok: false, reason: 'TAKEN', taken: true, message: 'An account with this email already exists' },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const result = await checkEmail(email)
  return NextResponse.json(
    {
      ok: result.ok,
      ...(result.reason ? { reason: result.reason, message: emailCheckMessage(result) } : {}),
      ...(result.suggestion ? { suggestion: result.suggestion } : {}),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
