import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireVerifiedUser } from '@/lib/auth-guards'

const MAX_LENGTH = 300

function initials(username: string) {
  return username.slice(0, 2).toUpperCase()
}

function shape(comment: { id: string; text: string; author: { username: string } }) {
  return {
    id: comment.id,
    username: comment.author.username,
    avatar: initials(comment.author.username),
    text: comment.text,
  }
}

/**
 * GET /api/comments/[beatId] — all persisted comments on a beat, oldest
 * first. Public read (the feed itself is behind auth; this stays open so a
 * fresh page render can hydrate the modal).
 */
export async function GET(_request: Request, ctx: { params: Promise<{ beatId: string }> }) {
  const { beatId } = await ctx.params
  const beat = await prisma.beat.findFirst({
    where: { id: beatId, removedAt: null, producer: { suspendedAt: null } },
    select: { visibility: true },
  })
  if (!beat || beat.visibility === 'PRIVATE') {
    return NextResponse.json({ error: 'Beat not found' }, { status: 404 })
  }
  const rows = await prisma.comment.findMany({
    where: { beatId, removedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, text: true, author: { select: { username: true } } },
    take: 200,
  })
  return NextResponse.json({ comments: rows.map(shape) })
}

/**
 * POST /api/comments/[beatId] — { text }. Requires a verified user. Writes
 * the Comment row and bumps the `Beat.comments` display counter atomically;
 * returns the shaped comment so the modal can append it without a refetch.
 */
export async function POST(request: Request, ctx: { params: Promise<{ beatId: string }> }) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified

  const { beatId } = await ctx.params

  let body: { text?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  if (!text) return NextResponse.json({ error: 'Comment is required' }, { status: 400 })
  if (text.length > MAX_LENGTH) {
    return NextResponse.json({ error: `Comment is too long (max ${MAX_LENGTH} characters)` }, { status: 400 })
  }

  const beat = await prisma.beat.findFirst({
    where: { id: beatId, removedAt: null, producer: { suspendedAt: null } },
    select: { id: true, visibility: true },
  })
  if (!beat || beat.visibility === 'PRIVATE') return NextResponse.json({ error: 'Beat not found' }, { status: 404 })

  const created = await prisma.$transaction([
    prisma.comment.create({
      data: { beatId, authorId: verified.userId, text },
      select: { id: true, text: true, author: { select: { username: true } } },
    }),
    prisma.beat.update({ where: { id: beatId }, data: { comments: { increment: 1 } } }),
  ])

  return NextResponse.json({ comment: shape(created[0]) }, { status: 201 })
}
