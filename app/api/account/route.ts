import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { phoneEnabled } from '@/lib/sms'
import { isGoogleSsoConfigured } from '@/lib/sso/config'

/** Current account for the Settings page. */
export async function GET() {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: {
      username: true,
      email: true,
      pendingEmail: true,
      emailVerifiedAt: true,
      phone: true,
      phoneVerifiedAt: true,
      pendingPhone: true,
      password: true,
      passwordChangedAt: true,
      role: true,
      emailOffers: true,
      emailSales: true,
      identities: { select: { provider: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
      interests: { select: { name: true } },
    },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  return NextResponse.json({
    username: user.username,
    email: user.email,
    pendingEmail: user.pendingEmail,
    emailVerified: !!user.emailVerifiedAt,
    phone: user.phone,
    phoneVerified: !!user.phoneVerifiedAt,
    pendingPhone: user.pendingPhone,
    hasPassword: !!user.password,
    passwordChangedAt: user.passwordChangedAt?.toISOString() ?? null,
    phoneEnabled: phoneEnabled(),
    role: user.role,
    emailOffers: user.emailOffers,
    emailSales: user.emailSales,
    identities: user.identities.map(identity => ({
      provider: identity.provider,
      createdAt: identity.createdAt.toISOString(),
    })),
    genres: user.role === 'ARTIST' ? user.interests.map(tag => tag.name).sort((a, b) => a.localeCompare(b)) : [],
    googleSsoEnabled: isGoogleSsoConfigured(),
  })
}
