import { NextResponse } from 'next/server'
import { auth, unstable_update } from '@/lib/auth'
import { completeGoogleOnboarding } from '@/lib/sso/onboarding'

/**
 * POST /api/auth/sso/complete — finishes a pending Google signup.
 * The pending identity comes from the encrypted JWT, never from the client.
 */
export async function POST(request: Request) {
  const session = await auth()
  if (session?.user?.id) {
    return NextResponse.json({ error: 'Your account is already set up.' }, { status: 409 })
  }
  const pending = session?.pendingOnboarding
  if (!pending) {
    return NextResponse.json(
      { error: 'Google sign-in expired. Try continuing with Google again.', code: 'PENDING_EXPIRED' },
      { status: 401 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const result = await completeGoogleOnboarding(
    {
      sub: pending.sub,
      email: pending.email,
      name: pending.name,
      emailVerified: true,
    },
    body,
  )
  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        ...(result.field ? { field: result.field } : {}),
        ...(result.existingEmail ? { existingEmail: true } : {}),
      },
      { status: result.status },
    )
  }

  try {
    await unstable_update({})
  } catch (error) {
    // The account + identity exist, so the next Google login will resolve it.
    console.error('SSO session promotion error:', error)
  }

  return NextResponse.json({ ok: true, user: result.user })
}
