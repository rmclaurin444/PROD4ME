import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/auth'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { beatInclude, getBeats, getBeatsPage, getOwnBeatsPage, shapeBeat } from '@/lib/beats'
import { BUCKET_ARTWORK, BUCKET_AUDIO, keyBelongsTo, objectExists } from '@/lib/storage'
import { dollarsToCents } from '@/lib/offers'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { acceptsPayments, SET_UP_PAYOUTS_FIRST } from '@/lib/payouts'
import { getMinPaidPriceCents, meetsMinPaidPrice, paidPriceTooLowError } from '@/lib/platform-settings'
import { rebuildBeatVector } from '@/lib/recommendations/vectors.ts'
import { getYouTubeImportAvailability } from '@/lib/youtube/availability'
import {
  PlaylistFullError,
  PlaylistNotFoundError,
  reservePlaylistSlotForNewBeat,
} from '@/lib/playlists'

class ImportAlreadyPublishedError extends Error {
  constructor() {
    super('This import was already published')
    this.name = 'ImportAlreadyPublishedError'
  }
}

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
    p.every(
      (v: unknown) =>
        typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
    )
  )
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  if (params.get('mine') === '1') {
    const session = await auth()
    if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (session.user.role !== 'PRODUCER') {
      return NextResponse.json({ error: 'Only producers own beats' }, { status: 403 })
    }
    const offset = Number.parseInt(params.get('offset') ?? '0', 10)
    const limit = Number.parseInt(params.get('limit') ?? '24', 10)
    const page = await getOwnBeatsPage(session.user.id, offset, limit)
    return NextResponse.json(page)
  }
  const title = params.get('title')
  if (title) {
    const beat = await prisma.beat.findFirst({
      where: { title, visibility: 'PUBLIC', removedAt: null, producer: { suspendedAt: null } },
      include: beatInclude,
    })
    return NextResponse.json({ beats: beat ? [await shapeBeat(beat)] : [] })
  }
  if (params.has('offset') || params.has('limit')) {
    const parsedLimit = Number.parseInt(params.get('limit') ?? '10', 10)
    const parsedOffset = Number.parseInt(params.get('offset') ?? '0', 10)
    const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 50) : 10
    const offset = Number.isFinite(parsedOffset) ? Math.max(parsedOffset, 0) : 0
    const { beats, total } = await getBeatsPage(offset, limit)
    return NextResponse.json({ beats, total })
  }
  const beats = await getBeats()
  return NextResponse.json({ beats })
}

export async function POST(request: Request) {
  const verified = await requireVerifiedUser()
  if (verified instanceof NextResponse) return verified
  const session = { user: { id: verified.userId, role: verified.role } }

  if (session.user.role !== 'PRODUCER') {
    return NextResponse.json({ error: 'Only producers can upload beats' }, { status: 403 })
  }

  let body: {
    title?: string
    bpm?: number | null
    musicalKey?: string | null
    price?: number
    exclusivePrice?: number | null
    tags?: string[]
    audioKey?: string
    artKey?: string | null
    artPreset?: string | null
    peaks?: number[]
    durationSec?: number | null
    playlistId?: string | null
    visibility?: string
    importId?: string | null
  }

  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const { title, bpm, musicalKey, price, tags, audioKey, artKey, artPreset, peaks, durationSec } = body

  const visibility = body.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC'
  if (body.visibility !== undefined && body.visibility !== 'PUBLIC' && body.visibility !== 'PRIVATE') {
    return NextResponse.json({ error: 'Visibility must be PUBLIC or PRIVATE' }, { status: 400 })
  }

  if (!title || title.trim().length === 0) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  }

  // Optional playlist assignment: the playlist must belong to this producer,
  // have room under the cap, and the beat appends to its tail server-side.
  let playlistId: string | null = null
  if (body.playlistId !== undefined && body.playlistId !== null && body.playlistId !== '') {
    if (typeof body.playlistId !== 'string') {
      return NextResponse.json({ error: 'Playlist not found' }, { status: 400 })
    }
    playlistId = body.playlistId
  }

  if (!audioKey) {
    return NextResponse.json({ error: 'Audio file is required' }, { status: 400 })
  }

  // Imported YouTube rows may still publish after replacing their audio with
  // the producer's original file; the import row proves the source video ID.
  let importRow: Awaited<ReturnType<typeof prisma.youTubeImport.findFirst>> = null
  if (body.importId !== undefined && body.importId !== null && body.importId !== '') {
    if (!getYouTubeImportAvailability().available) {
      return NextResponse.json({ error: 'YouTube import is unavailable' }, { status: 403 })
    }
    if (typeof body.importId !== 'string') {
      return NextResponse.json({ error: 'Invalid import' }, { status: 400 })
    }
    importRow = await prisma.youTubeImport.findFirst({
      where: { id: body.importId, producerId: session.user.id, beatId: null },
    })
    if (!importRow) {
      return NextResponse.json({ error: 'Import not found or already published' }, { status: 400 })
    }
    if (importRow.status !== 'READY') {
      return NextResponse.json({ error: 'Import audio is not ready yet' }, { status: 400 })
    }
  }

  // Verify the uploads the client references actually landed in R2
  // (HeadObject) and belong to this user — never trust the browser.
  if (!keyBelongsTo(audioKey, 'audio', session.user.id)) {
    return NextResponse.json({ error: 'Invalid audio key' }, { status: 400 })
  }
  if (!(await objectExists(BUCKET_AUDIO, audioKey))) {
    return NextResponse.json(
      { error: 'Audio upload not found — upload the file again' },
      { status: 400 }
    )
  }
  if (artKey) {
    if (!keyBelongsTo(artKey, 'artwork', session.user.id)) {
      return NextResponse.json({ error: 'Invalid artwork key' }, { status: 400 })
    }
    if (!(await objectExists(BUCKET_ARTWORK, artKey))) {
      return NextResponse.json(
        { error: 'Artwork upload not found — upload the file again' },
        { status: 400 }
      )
    }
  }

  if (typeof price !== 'number' || price < 0 || price > MAX_PRICE_DOLLARS) {
    return NextResponse.json({ error: `Price must be between 0 and ${MAX_PRICE_DOLLARS}` }, { status: 400 })
  }
  // Prompt 19: free ($0) stays allowed; anything paid must meet the minimum
  if (price > 0 && !meetsMinPaidPrice(Math.round(price * 100), await getMinPaidPriceCents())) {
    return NextResponse.json({ error: paidPriceTooLowError(await getMinPaidPriceCents()) }, { status: 400 })
  }

  let exclusivePriceCents: number | null = null
  const minPaidPriceCents = await getMinPaidPriceCents()
  if (body.exclusivePrice !== null && body.exclusivePrice !== undefined) {
    const exclusive = Number(body.exclusivePrice)
    if (!Number.isFinite(exclusive) || !meetsMinPaidPrice(Math.round(exclusive * 100), minPaidPriceCents)) {
      return NextResponse.json({ error: paidPriceTooLowError(minPaidPriceCents) }, { status: 400 })
    }
    if (exclusive > MAX_PRICE_DOLLARS) {
      return NextResponse.json({ error: `Exclusive price must be at most $${MAX_PRICE_DOLLARS}` }, { status: 400 })
    }
    if (exclusive <= price) {
      return NextResponse.json(
        { error: 'Exclusive price must be greater than the non-exclusive price' },
        { status: 400 }
      )
    }
    exclusivePriceCents = dollarsToCents(exclusive)
  }

  // Prompt 17: paid beats need active payouts (the sale is paid out through
  // Stripe Connect). Free beats can always be published.
  if (price > 0 || exclusivePriceCents !== null) {
    const me = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { stripeAccountId: true, payoutsStatus: true },
    })
    if (!me || !acceptsPayments(me)) {
      return NextResponse.json({ error: SET_UP_PAYOUTS_FIRST, code: 'PAYOUTS_REQUIRED' }, { status: 409 })
    }
  }

  const cleanTags = Array.from(
    new Set(
      (tags ?? [])
        .map(t => t.trim().toLowerCase())
        .filter(t => t.length > 0 && t.length <= 24)
    )
  ).slice(0, 8)

  // Resolve tags by slug OR name: some seeded tags hold a slug that differs
  // from slugify(name), so a slug-only connectOrCreate would miss them and the
  // create would collide on the unique `name`.
  const wantedTags = cleanTags.map(name => ({ name, slug: slugify(name) }))
  const existingTags = wantedTags.length
    ? await prisma.tag.findMany({
        where: {
          OR: [
            { slug: { in: wantedTags.map(w => w.slug) } },
            { name: { in: wantedTags.map(w => w.name) } },
          ],
        },
        select: { id: true, name: true, slug: true },
      })
    : []
  const existingSlugs = new Set(existingTags.map(t => t.slug))
  const existingNames = new Set(existingTags.map(t => t.name))
  const tagsToCreate = wantedTags.filter(
    w => !existingSlugs.has(w.slug) && !existingNames.has(w.name)
  )

  try {
    const beat = await prisma.$transaction(async tx => {
      let playlistPosition: number | null = null
      if (playlistId) {
        playlistPosition = await reservePlaylistSlotForNewBeat(tx, playlistId, session.user.id)
      }
      const created = await tx.beat.create({
        data: {
          title: title.trim(),
          bpm: typeof bpm === 'number' ? bpm : null,
          musicalKey: musicalKey?.trim() || null,
          price,
          exclusivePriceCents,
          audioKey,
          artKey: artKey ?? null,
          artUrl: null,
          artPreset: artPreset ?? null,
          visibility,
          peaks: isValidPeaks(peaks) ? peaks : Prisma.JsonNull,
          durationSec: typeof durationSec === 'number' ? durationSec : null,
          youtubeVideoId: importRow?.youtubeVideoId ?? null,
          playlistId,
          playlistPosition,
          producerId: session.user.id,
          tags: {
            connect: existingTags.map(tag => ({ id: tag.id })),
            create: tagsToCreate.map(tag => ({
              name: tag.name,
              slug: tag.slug,
            })),
          },
        },
        include: beatInclude,
      })
      if (importRow) {
        const claimed = await tx.youTubeImport.updateMany({
          where: { id: importRow.id, producerId: session.user.id, beatId: null },
          data: { beatId: created.id },
        })
        if (claimed.count !== 1) throw new ImportAlreadyPublishedError()
      }
      return created
    })

    const createdTags = await prisma.tag.findMany({
      where: { beats: { some: { id: beat.id } } },
      select: { id: true },
    })
    for (const tag of createdTags) {
      await prisma.tag.update({
        where: { id: tag.id },
        data: { useCount: { increment: 1 } },
      })
    }

    // vector: keep the beat's tagVector in sync (tags are immutable afterwards
    // in the current product, so creation is the only hook today). Fire and
    // forget — a vector failure must never fail an upload.
    void rebuildBeatVector(beat.id).catch(err =>
      console.warn('rebuildBeatVector failed for', beat.id, err)
    )

    return NextResponse.json(
      { beat: { ...beat, producer: { ...beat.producer, stripeAccountId: undefined } } },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof PlaylistFullError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    if (error instanceof PlaylistNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (error instanceof ImportAlreadyPublishedError) {
      return NextResponse.json({ error: error.message }, { status: 409 })
    }
    console.error('Beat create error:', error)
    return NextResponse.json({ error: 'Could not save beat' }, { status: 500 })
  }
}


