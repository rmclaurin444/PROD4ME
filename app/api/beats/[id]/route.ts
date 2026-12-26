import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { dollarsToCents } from '@/lib/offers'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { acceptsPayments, SET_UP_PAYOUTS_FIRST } from '@/lib/payouts'
import { getMinPaidPriceCents, meetsMinPaidPrice, paidPriceTooLowError } from '@/lib/platform-settings'
import {
  BUCKET_ARTWORK,
  BUCKET_AUDIO,
  deleteObject,
  keyBelongsTo,
  objectExists,
} from '@/lib/storage'
import { beatInclude, getBeat, shapeBeat, type BeatWithRelations } from '@/lib/beats'
import { rebuildBeatVector } from '@/lib/recommendations/vectors.ts'
import {
  PlaylistFullError,
  PlaylistNotFoundError,
  reservePlaylistSlotForNewBeat,
} from '@/lib/playlists'

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

const ARTWORK_PRESETS = new Set(['acid', 'ember', 'neon', 'violet', 'mono', 'sunset'])

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function isValidPeaks(p: unknown): p is number[] {
  return (
    Array.isArray(p) &&
    p.length > 0 &&
    p.length <= 256 &&
    p.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1)
  )
}

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const beat = await getBeat(id)
  if (!beat) return bad('Beat not found', 404)
  if (beat.visibility === 'PRIVATE') {
    const session = await auth()
    if (session?.user?.id !== beat.producerId) return bad('Beat not found', 404)
  }
  return NextResponse.json({ beat })
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers can edit beats', 403)

  const { id } = await ctx.params

  let body: {
    title?: unknown
    bpm?: unknown
    musicalKey?: unknown
    tags?: unknown
    price?: unknown
    exclusivePrice?: unknown
    artKey?: unknown
    artPreset?: unknown
    visibility?: unknown
    audioKey?: unknown
    durationSec?: unknown
    peaks?: unknown
    playlistId?: unknown
    newPlaylist?: unknown
  }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  const beat = await prisma.beat.findUnique({
    where: { id },
    include: { tags: { select: { id: true, name: true, slug: true } } },
  })
  if (!beat) return bad('Beat not found', 404)
  if (beat.producerId !== session.user.id) return bad('You can only edit your own beats', 403)

  // ── basic metadata ────────────────────────────────────────────────────────
  const data: Prisma.BeatUpdateInput = {}

  if (body.title !== undefined) {
    if (typeof body.title !== 'string') return bad('Title must be text')
    const title = body.title.trim()
    if (!title) return bad('Title is required')
    if (title.length > 120) return bad('Title is too long (max 120 characters)')
    data.title = title
  }
  if (body.bpm !== undefined) {
    if (body.bpm === null || body.bpm === '') data.bpm = null
    else {
      const bpm = Number(body.bpm)
      if (!Number.isFinite(bpm) || bpm <= 0 || bpm > 400) return bad('BPM must be a number between 1 and 400')
      data.bpm = Math.round(bpm)
    }
  }
  if (body.musicalKey !== undefined) {
    if (body.musicalKey === null) data.musicalKey = null
    else if (typeof body.musicalKey !== 'string') return bad('Musical key must be text')
    else {
      const key = body.musicalKey.trim()
      if (key.length > 60) return bad('Musical key is too long (max 60 characters)')
      data.musicalKey = key || null
    }
  }
  if (body.visibility !== undefined) {
    if (body.visibility !== 'PUBLIC' && body.visibility !== 'PRIVATE') {
      return bad('Visibility must be PUBLIC or PRIVATE')
    }
    data.visibility = body.visibility
  }

  // ── artwork (uploaded key or built-in preset; both null → inherit playlist art) ──
  const nextArtKey =
    body.artKey === undefined ? beat.artKey : typeof body.artKey === 'string' && body.artKey.trim() ? body.artKey.trim() : null
  const hasNewArtUpload =
    body.artKey !== undefined && typeof body.artKey === 'string' && body.artKey.trim().length > 0
  if (hasNewArtUpload) {
    if (!keyBelongsTo(nextArtKey!, 'artwork', session.user.id)) return bad('Invalid artwork key')
    if (!(await objectExists(BUCKET_ARTWORK, nextArtKey!))) return bad('Artwork upload not found — upload the file again')
    data.artKey = nextArtKey
    data.artUrl = null
    data.artPreset = null
  } else if (body.artKey !== undefined) {
    data.artKey = null
    data.artUrl = null
  }
  if (body.artPreset !== undefined && !hasNewArtUpload) {
    if (body.artPreset === null || body.artPreset === '') {
      data.artPreset = null
    } else if (typeof body.artPreset === 'string' && ARTWORK_PRESETS.has(body.artPreset)) {
      data.artPreset = body.artPreset
      data.artKey = null
      data.artUrl = null
    } else {
      return bad('Unknown artwork preset')
    }
  }

  // ── audio replacement ────────────────────────────────────────────────────
  const nextAudioKey =
    body.audioKey === undefined ? beat.audioKey : typeof body.audioKey === 'string' ? body.audioKey.trim() : ''
  if (body.audioKey !== undefined) {
    if (!nextAudioKey) return bad('Audio key is required')
    if (!keyBelongsTo(nextAudioKey, 'audio', session.user.id)) return bad('Invalid audio key')
    if (!(await objectExists(BUCKET_AUDIO, nextAudioKey))) {
      return bad('Audio upload not found — upload the file again')
    }
    data.audioKey = nextAudioKey
    if (body.durationSec !== undefined) {
      data.durationSec = typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) ? Math.max(0, Math.round(body.durationSec)) : null
    }
    data.peaks = isValidPeaks(body.peaks) ? body.peaks : Prisma.JsonNull
  }


  // ── pricing ──────────────────────────────────────────────────────────────
  const price = body.price === undefined ? beat.price : Number(body.price)
  if (
    body.price !== undefined &&
    (typeof body.price !== 'number' || !Number.isFinite(price) || price < 0 || price > MAX_PRICE_DOLLARS)
  ) {
    return bad(`Price must be between 0 and ${MAX_PRICE_DOLLARS}`)
  }
  const minPaidPriceCents = await getMinPaidPriceCents()
  if (body.price !== undefined && price > 0 && !meetsMinPaidPrice(Math.round(price * 100), minPaidPriceCents)) {
    return bad(paidPriceTooLowError(minPaidPriceCents))
  }

  let exclusivePriceCents: number | null
  if (body.exclusivePrice === undefined) {
    exclusivePriceCents = beat.exclusivePriceCents
  } else if (body.exclusivePrice === null || body.exclusivePrice === '') {
    exclusivePriceCents = null
  } else {
    const exclusive = Number(body.exclusivePrice)
    if (!Number.isFinite(exclusive) || !meetsMinPaidPrice(Math.round(exclusive * 100), minPaidPriceCents)) {
      return bad(paidPriceTooLowError(minPaidPriceCents))
    }
    if (exclusive > MAX_PRICE_DOLLARS) {
      return bad(`Exclusive price must be at most $${MAX_PRICE_DOLLARS}`)
    }
    if (exclusive <= price) {
      return bad('Exclusive price must be greater than the non-exclusive price')
    }
    exclusivePriceCents = dollarsToCents(exclusive)
  }

  if (exclusivePriceCents !== null && exclusivePriceCents <= Math.round(price * 100)) {
    return bad('Exclusive price must be greater than the non-exclusive price')
  }
  if (beat.exclusiveSold && exclusivePriceCents !== beat.exclusivePriceCents) {
    return bad('Exclusive price cannot be changed once the exclusive has sold', 409)
  }
  if (body.price !== undefined) data.price = price
  if (body.exclusivePrice !== undefined) data.exclusivePriceCents = exclusivePriceCents

  // Prompt 17: setting/changing a paid price needs active payouts. Making a
  // beat free (or leaving an existing price untouched while editing metadata,
  // artwork or audio) is always allowed.
  const priceChanged = body.price !== undefined && price !== beat.price
  const exclusiveChanged =
    body.exclusivePrice !== undefined && exclusivePriceCents !== beat.exclusivePriceCents
  const setsPaidPrice =
    (priceChanged && price > 0) || (exclusiveChanged && exclusivePriceCents !== null)
  if (setsPaidPrice) {
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { stripeAccountId: true, payoutsStatus: true },
    })
    if (!me || !acceptsPayments(me)) {
      return NextResponse.json({ error: SET_UP_PAYOUTS_FIRST, code: 'PAYOUTS_REQUIRED' }, { status: 409 })
    }
  }

  // ── tags ─────────────────────────────────────────────────────────────────
  let nextTagIds: string[] | null = null
  let oldTagIds: string[] = beat.tags.map(t => t.id)
  let tagsChanged = false
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.some(t => typeof t !== 'string')) {
      return bad('Tags must be a list of text values')
    }
    tagsChanged = true
    const cleanTags = Array.from(
      new Set(body.tags.map(t => (t as string).trim().toLowerCase()).filter(t => t.length > 0 && t.length <= 24))
    ).slice(0, 8)
    const wanted = cleanTags.map(name => ({ name, slug: slugify(name) }))
    const existing = wanted.length
      ? await prisma.tag.findMany({
          where: {
            OR: [
              { slug: { in: wanted.map(w => w.slug) } },
              { name: { in: wanted.map(w => w.name) } },
            ],
          },
          select: { id: true, name: true, slug: true },
        })
      : []
    const bySlug = new Map(existing.map(t => [t.slug, t]))
    const byName = new Map(existing.map(t => [t.name, t]))
    nextTagIds = []
    for (const w of wanted) {
      const found = bySlug.get(w.slug) ?? byName.get(w.name)
      if (found) nextTagIds.push(found.id)
    }
    const missing = wanted.filter(w => !bySlug.has(w.slug) && !byName.has(w.name))
    // create missing tags inside the update below; collect ids after update by name
    data.tags = {
      set: nextTagIds.map(id => ({ id })),
      create: missing.map(tag => ({ name: tag.name, slug: tag.slug })),
    }
  }

  // ── playlist assignment / creation ───────────────────────────────────────
  type PlaylistAssignment =
    | { kind: 'none' }
    | { kind: 'remove' }
    | { kind: 'existing'; playlistId: string }
    | {
        kind: 'new'
        draft: {
          title: string
          description: string | null
          artKey: string | null
          artPreset: string | null
        }
      }
  let playlistAssignment: PlaylistAssignment = { kind: 'none' }

  if (body.newPlaylist !== undefined) {
    if (body.playlistId !== undefined) {
      return bad('Choose either an existing playlist or a new playlist, not both')
    }
    const raw = body.newPlaylist
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return bad('New playlist must be an object')
    }
    const draft = raw as Record<string, unknown>
    if (typeof draft.title !== 'string' || !draft.title.trim()) {
      return bad('Playlist title is required')
    }
    const playlistTitle = draft.title.trim()
    if (playlistTitle.length > 80) return bad('Playlist title is too long (max 80 characters)')
    if (
      draft.description !== undefined &&
      draft.description !== null &&
      typeof draft.description !== 'string'
    ) {
      return bad('Description must be text')
    }
    const description =
      typeof draft.description === 'string' ? draft.description.trim() || null : null
    if (description && description.length > 280) {
      return bad('Description is too long (max 280 characters)')
    }
    let playlistArtKey: string | null = null
    let playlistArtPreset: string | null = null
    if (typeof draft.artKey === 'string' && draft.artKey.trim()) {
      playlistArtKey = draft.artKey.trim()
      if (!keyBelongsTo(playlistArtKey, 'artwork', session.user.id)) {
        return bad('Invalid artwork key')
      }
      if (!(await objectExists(BUCKET_ARTWORK, playlistArtKey))) {
        return bad('Artwork upload not found — upload the file again')
      }
    } else if (typeof draft.artPreset === 'string' && draft.artPreset.trim()) {
      const preset = draft.artPreset.trim()
      if (!ARTWORK_PRESETS.has(preset)) return bad('Unknown artwork preset')
      playlistArtPreset = preset
    } else if (draft.artPreset !== undefined && draft.artPreset !== null && draft.artPreset !== '') {
      return bad('Unknown artwork preset')
    }
    playlistAssignment = {
      kind: 'new',
      draft: {
        title: playlistTitle,
        description,
        artKey: playlistArtKey,
        artPreset: playlistArtKey ? null : playlistArtPreset,
      },
    }
  } else if (body.playlistId !== undefined) {
    if (body.playlistId === null || body.playlistId === '') {
      if (beat.playlistId !== null) playlistAssignment = { kind: 'remove' }
    } else if (typeof body.playlistId === 'string') {
      if (body.playlistId !== beat.playlistId) {
        playlistAssignment = { kind: 'existing', playlistId: body.playlistId }
      }
    } else {
      return bad('Playlist not found')
    }
  }

  let updated: BeatWithRelations
  try {
    updated = await prisma.$transaction(async tx => {
      const playlistFields: Prisma.BeatUpdateInput = {}
      if (playlistAssignment.kind === 'remove') {
        playlistFields.playlist = { disconnect: true }
        playlistFields.playlistPosition = null
      } else if (playlistAssignment.kind === 'existing') {
        const position = await reservePlaylistSlotForNewBeat(
          tx,
          playlistAssignment.playlistId,
          session.user.id,
        )
        playlistFields.playlist = { connect: { id: playlistAssignment.playlistId } }
        playlistFields.playlistPosition = position
      } else if (playlistAssignment.kind === 'new') {
        const created = await tx.playlist.create({
          data: {
            producerId: session.user.id,
            ...playlistAssignment.draft,
            visibility: 'PUBLIC',
          },
        })
        playlistFields.playlist = { connect: { id: created.id } }
        playlistFields.playlistPosition = 0
      }
      return tx.beat.update({
        where: { id },
        data: { ...data, ...playlistFields },
        include: beatInclude,
      })
    })
  } catch (error) {
    if (error instanceof PlaylistFullError) return bad(error.message, 409)
    if (error instanceof PlaylistNotFoundError) return bad(error.message, 400)
    console.error('Beat update error:', error)
    return bad('Could not update beat', 500)
  }

  if (tagsChanged) {
    const nowTags = await prisma.tag.findMany({
      where: { beats: { some: { id } } },
      select: { id: true },
    })
    const nowIds = new Set(nowTags.map(t => t.id))
    const oldSet = new Set(oldTagIds)
    const removed = oldTagIds.filter(tid => !nowIds.has(tid))
    const added = nowTags.map(t => t.id).filter(tid => !oldSet.has(tid))
    for (const tid of removed) {
      await prisma.tag.update({ where: { id: tid }, data: { useCount: { decrement: 1 } } }).catch(() => {})
    }
    for (const tid of added) {
      await prisma.tag.update({ where: { id: tid }, data: { useCount: { increment: 1 } } }).catch(() => {})
    }
    void rebuildBeatVector(beat.id).catch(err => console.warn('rebuildBeatVector failed for', beat.id, err))
  }

  // Delete replaced R2 objects best-effort after the DB update succeeds.
  if (beat.artKey && beat.artKey !== updated.artKey && keyBelongsTo(beat.artKey, 'artwork', session.user.id)) {
    await deleteObject({ bucket: BUCKET_ARTWORK, key: beat.artKey }).catch(error =>
      console.error(`Could not delete old artwork ${beat.artKey}:`, error)
    )
  }
  if (beat.audioKey && beat.audioKey !== updated.audioKey && keyBelongsTo(beat.audioKey, 'audio', session.user.id)) {
    await deleteObject({ bucket: BUCKET_AUDIO, key: beat.audioKey }).catch(error =>
      console.error(`Could not delete old audio ${beat.audioKey}:`, error)
    )
  }

  return NextResponse.json({ beat: await shapeBeat(updated, { owner: true }) })
}

/**
 * DELETE /api/beats/[id] — owner-only, hard delete.
 *
 * Guard rails:
 *  - Beats with licenses or payments can NOT be deleted: the cascades would
 *    erase the buyer's license and the sale's payment/receipt history.
 *  - A beat marked exclusive-sold can not be deleted either (same history rule).
 *  - R2 objects (audio in the private bucket, artwork in the public bucket)
 *    are deleted best-effort AFTER the DB delete succeeds — keys that don't
 *    belong to this producer are never touched, and a failed R2 delete is
 *    logged, not fatal.
 */
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers can delete beats', 403)

  const { id } = await ctx.params
  const beat = await prisma.beat.findUnique({
    where: { id },
    select: {
      producerId: true,
      audioKey: true,
      artKey: true,
      exclusiveSold: true,
      _count: { select: { licenses: true, payments: true } },
    },
  })
  if (!beat) return bad('Beat not found', 404)
  if (beat.producerId !== session.user.id) return bad('You can only delete your own beats', 403)
  if (beat._count.licenses > 0 || beat._count.payments > 0 || beat.exclusiveSold) {
    return bad(
      'This beat has been sold or licensed — deletion is disabled to protect purchase history',
      409
    )
  }

  await prisma.beat.delete({ where: { id } })

  for (const [bucket, key, prefix] of [
    [BUCKET_AUDIO, beat.audioKey, 'audio'],
    ...(beat.artKey ? [[BUCKET_ARTWORK, beat.artKey, 'artwork'] as const] : []),
  ] as Array<[string, string, string]>) {
    // only keys this producer could have minted — never touch other users' objects
    if (!keyBelongsTo(key, prefix, session.user.id)) continue
    try {
      await deleteObject({ bucket, key })
    } catch (error) {
      console.error(`Could not delete ${bucket}/${key} after beat deletion:`, error)
    }
  }

  return NextResponse.json({ ok: true })
}
