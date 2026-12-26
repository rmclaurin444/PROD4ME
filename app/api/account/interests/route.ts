import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { normalizeGenres } from '@/lib/genres'
import { getOrCreateGenreTags } from '@/lib/tags'

/** PATCH /api/account/interests — { genres: string[] } (Artist accounts only) */
export async function PATCH(request: Request) {
  const authed = await requireVerifiedUser()
  if (authed instanceof NextResponse) return authed

  const user = await prisma.user.findUnique({
    where: { id: authed.userId },
    select: { id: true, role: true, interests: { select: { id: true } } },
  })
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (user.role !== 'ARTIST') {
    return NextResponse.json({ error: 'Only artist accounts have genre interests.' }, { status: 403 })
  }

  let body: { genres?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  if (!Array.isArray(body.genres)) {
    return NextResponse.json({ error: 'Genres must be a list of strings' }, { status: 400 })
  }

  const { genres, error } = normalizeGenres(body.genres)
  if (error) return NextResponse.json({ error }, { status: 400 })

  const tags = await getOrCreateGenreTags(genres)
  const newIds = tags.map(tag => tag.id)
  const oldIds = new Set(user.interests.map(tag => tag.id))
  const newIdSet = new Set(newIds)
  const added = newIds.filter(id => !oldIds.has(id))
  const removed = [...oldIds].filter(id => !newIdSet.has(id))

  const ops = [
    prisma.user.update({
      where: { id: user.id },
      data: { interests: { set: newIds.map(id => ({ id })) } },
      select: { id: true },
    }),
    ...(added.length > 0
      ? [
          prisma.tag.updateMany({
            where: { id: { in: added } },
            data: { interestCount: { increment: 1 } },
          }),
        ]
      : []),
    ...(removed.length > 0
      ? [
          prisma.tag.updateMany({
            where: { id: { in: removed }, interestCount: { gt: 0 } },
            data: { interestCount: { decrement: 1 } },
          }),
        ]
      : []),
  ]
  await prisma.$transaction(ops)

  return NextResponse.json({ ok: true, genres: genres.map(genre => genre.name) })
}
