import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { staffRole, type StaffRole } from '@/lib/admin'
import { tryGetAppUrl } from '@/lib/app-url'

export type StaffSession = {
  userId: string
  email: string
  role: StaffRole
}

/**
 * Shared server-side guard for /api/admin/* routes. Re-checks the allowlist
 * on every request. `role` = ADMIN requires an admin; default allows both
 * support and admin.
 */
export async function requireStaff(options: { role?: StaffRole } = {}): Promise<NextResponse | StaffSession> {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  const role = staffRole(verified.email)
  if (!role) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (options.role === 'ADMIN' && role !== 'ADMIN') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
  }
  return { userId: verified.userId, email: verified.email, role }
}

/** Guard for a Request, including same-origin validation on mutations. */
export async function requireStaffRequest(
  request: Request,
  options: { role?: StaffRole; mutation?: boolean } = {}
): Promise<NextResponse | StaffSession> {
  if (options.mutation) {
    const origin = request.headers.get('origin')
    if (origin) {
      // Behind a reverse proxy (Railway) request.url carries the internal
      // service address, while the browser sends the public Origin. Compare
      // against the configured app origin and proxy-forwarded host instead.
      const requestUrl = new URL(request.url)
      const forwardedProto = (request.headers.get('x-forwarded-proto') ?? requestUrl.protocol.replace(':', ''))
        .split(',')[0]
        .trim()
      const forwardedHost = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? '')
        .split(',')[0]
        .trim()
      const allowed = new Set<string>([requestUrl.origin])
      const appUrl = tryGetAppUrl()
      if (appUrl) {
        try {
          allowed.add(new URL(appUrl).origin)
        } catch {
          // invalid app URL is rejected by env validation at startup
        }
      }
      if (forwardedHost) allowed.add(`${forwardedProto}://${forwardedHost}`)
      let originUrl: URL
      try {
        originUrl = new URL(origin)
      } catch {
        return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 })
      }
      if (!allowed.has(originUrl.origin)) {
        return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 })
      }
    }
  }
  return requireStaff(options)
}
