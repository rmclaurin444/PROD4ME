import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { staffRole, type StaffRole } from '@/lib/admin'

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
      const requestUrl = new URL(request.url)
      const originUrl = new URL(origin)
      if (originUrl.host !== requestUrl.host) {
        return NextResponse.json({ error: 'Cross-origin request rejected' }, { status: 403 })
      }
    }
  }
  return requireStaff(options)
}
