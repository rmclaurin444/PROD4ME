import { NextResponse } from 'next/server'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { isAdmin } from '@/lib/admin'
import {
  getPlatformSettingsWithMeta,
  parseFeeBps,
  parseMinPaidPriceCents,
  savePlatformSettings,
  MAX_FEE_BPS,
  MIN_FEE_BPS,
} from '@/lib/platform-settings'

export const dynamic = 'force-dynamic'

/** Admin-only guard, matching /api/dev/analytics. */
async function requireAdmin(): Promise<NextResponse | { userId: string; email: string }> {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  if (!isAdmin(verified.email)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  return verified
}

/**
 * GET /api/dev/settings — current fee + minimum paid price and the last
 * change (who and when) for the dev panel's Platform fee section.
 */
export async function GET() {
  const gate = await requireAdmin()
  if (gate instanceof NextResponse) return gate
  return NextResponse.json(await getPlatformSettingsWithMeta())
}

/**
 * PATCH /api/dev/settings — { feeBps? , minPaidPriceCents? }. Validates the
 * ranges server-side (fee 0–3000 bps, minimum $0.50–$600) and upserts the
 * PlatformSetting rows with the admin's email.
 */
export async function PATCH(request: Request) {
  const gate = await requireAdmin()
  if (gate instanceof NextResponse) return gate

  let body: { feeBps?: unknown; minPaidPriceCents?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  if (body.feeBps === undefined && body.minPaidPriceCents === undefined) {
    return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })
  }

  let feeBps: number | undefined
  let minPaidPriceCents: number | undefined
  if (body.feeBps !== undefined) {
    feeBps = parseFeeBps(body.feeBps) ?? undefined
    if (feeBps === undefined) {
      return NextResponse.json(
        { error: `Fee must be a whole number from ${MIN_FEE_BPS} to ${MAX_FEE_BPS} basis points (0–30%)` },
        { status: 400 }
      )
    }
  }
  if (body.minPaidPriceCents !== undefined) {
    minPaidPriceCents = parseMinPaidPriceCents(body.minPaidPriceCents) ?? undefined
    if (minPaidPriceCents === undefined) {
      return NextResponse.json({ error: 'Minimum paid price must be between $0.50 and $600' }, { status: 400 })
    }
  }

  const saved = await savePlatformSettings({ feeBps, minPaidPriceCents }, gate.email)
  return NextResponse.json({
    feeBps: saved.feeBps,
    minPaidPriceCents: saved.minPaidPriceCents,
    updatedAt: saved.updatedAt.toISOString(),
    updatedBy: saved.updatedBy,
  })
}
