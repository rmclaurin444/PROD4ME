import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { BUCKET_ARTWORK, deleteObject, keyBelongsTo, objectExists } from '@/lib/storage'

/** Logs (never throws) — a failed R2 delete must not fail the user's save. */
async function deleteOrphanedObject(bucket: string, key: string) {
  try {
    await deleteObject({ bucket, key })
  } catch (error) {
    console.error(`Could not delete replaced object ${key}:`, error)
  }
}

/**
 * PATCH /api/profile — saves bio, theme (id or custom JSON string), avatar
 * (object key) and banner (object key). Reads the user from the session.
 * Replacement images: the old object is deleted from R2 after the DB update
 * succeeds.
 */
export async function PATCH(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  let body: { bio?: unknown; theme?: unknown; avatar?: unknown; banner?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const data: { bio?: string; theme?: string; avatar?: string; banner?: string } = {}

  if (body.bio !== undefined) {
    const bio = typeof body.bio === 'string' ? body.bio.trim() : ''
    if (bio.length > 500) {
      return NextResponse.json({ error: 'Bio is too long (max 500 characters)' }, { status: 400 })
    }
    data.bio = bio
  }

  if (body.theme !== undefined) {
    if (typeof body.theme !== 'string' || body.theme.length === 0 || body.theme.length > 200) {
      return NextResponse.json({ error: 'Invalid theme' }, { status: 400 })
    }
    data.theme = body.theme
  }

  if (body.avatar !== undefined) {
    if (body.avatar !== null && (typeof body.avatar !== 'string' || body.avatar.length === 0 || body.avatar.length > 200)) {
      return NextResponse.json({ error: 'Invalid avatar key' }, { status: 400 })
    }
    data.avatar = body.avatar as string | undefined
  }

  if (body.banner !== undefined) {
    if (body.banner !== null && (typeof body.banner !== 'string' || body.banner.length === 0 || body.banner.length > 200)) {
      return NextResponse.json({ error: 'Invalid banner key' }, { status: 400 })
    }
    data.banner = body.banner as string | undefined
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  // Verify uploaded images exist in R2 before writing their keys, and that
  // the keys belong to this user.
  for (const field of ['avatar', 'banner'] as const) {
    const key = data[field]
    if (key === undefined || key === null) continue
    if (!keyBelongsTo(key, field === 'avatar' ? 'avatars' : 'banners', verified.userId)) {
      return NextResponse.json({ error: `Invalid ${field} key` }, { status: 400 })
    }
    if (!(await objectExists(BUCKET_ARTWORK, key))) {
      return NextResponse.json(
        { error: `${field === 'avatar' ? 'Avatar' : 'Banner'} upload not found — upload the file again` },
        { status: 400 }
      )
    }
  }

  const previous = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: { avatar: true, banner: true },
  })

  const user = await prisma.user.update({
    where: { id: verified.userId },
    data,
    select: { id: true, bio: true, theme: true, avatar: true, banner: true },
  })

  // Step 4: delete replaced objects after the DB update succeeds. Only keys
  // under this user's own prefixes are ever deleted.
  if (previous) {
    for (const field of ['avatar', 'banner'] as const) {
      const oldKey = previous[field]
      const newKey = user[field]
      if (
        oldKey &&
        oldKey !== newKey &&
        keyBelongsTo(oldKey, field === 'avatar' ? 'avatars' : 'banners', verified.userId)
      ) {
        await deleteOrphanedObject(BUCKET_ARTWORK, oldKey)
      }
    }
  }

  return NextResponse.json({ user })
}
