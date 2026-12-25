import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { requireVerifiedUser } from '@/lib/auth-guards'
import { prisma } from '@/lib/prisma'
import { dollarsToCents } from '@/lib/offers'
import { MAX_PRICE_DOLLARS } from '@/lib/money'
import { getMinPaidPriceCents, meetsMinPaidPrice, paidPriceTooLowError } from '@/lib/platform-settings'
import { BUCKET_ARTWORK, deleteObject, keyBelongsTo, objectExists } from '@/lib/storage'
import { clearPlaylistStoryClips } from '@/lib/stories'

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status })
}

async function loadOwnedPlaylist(id: string, producerId: string) {
  const playlist = await prisma.playlist.findUnique({
    where: { id },
    include: {
      beats: {
        select: {
          id: true,
          price: true,
          exclusivePriceCents: true,
          exclusiveSold: true,
          producerId: true,
          playlistPosition: true,
        },
      },
    },
  })
  if (!playlist) return { error: bad('Playlist not found', 404) }
  if (playlist.producerId !== producerId) return { error: bad('Not your playlist', 403) }
  return { playlist }
}

/**
 * Owner-only playlist updates. Body is all-optional:
 *  - title / description / artKey / artPreset — details
 *  - positions: [{ beatId, position }] — reorder (beats must be in this playlist)
 *  - removeBeatId — detach a beat (the beat itself is NOT deleted)
 *  - price — set every beat's non-exclusive price (same rules as PATCH
 *    /api/beats/[id]: 0 or 0.5–600 whole-dollar slider values)
 *  - exclusivePrice — set every beat's exclusive price; beats whose exclusive
 *    has already sold are skipped for the exclusive part
 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers own playlists', 403)

  const { id } = await ctx.params
  const loaded = await loadOwnedPlaylist(id, session.user.id)
  if (loaded.error) return loaded.error
  const playlist = loaded.playlist
  const ARTWORK_PRESETS = new Set(['acid', 'ember', 'neon', 'violet', 'mono', 'sunset'])
  let body: {
    title?: string
    description?: string | null
    artKey?: string | null
    artPreset?: string | null
    visibility?: string
    positions?: Array<{ beatId?: unknown; position?: unknown }>
    removeBeatId?: string
    addBeatIds?: string[]
    price?: number
    exclusivePrice?: number | string | null
  }
  try {
    body = await request.json()
  } catch {
    return bad('Invalid request body')
  }

  // ---- details ----
  if (body.title !== undefined) {
    const title = body.title.trim()
    if (!title) return bad('Playlist title is required')
    if (title.length > 80) return bad('Playlist title is too long (max 80 characters)')
  }
  if (body.description !== undefined && body.description !== null && body.description.length > 280) {
    return bad('Description is too long (max 280 characters)')
  }
  if (
    body.visibility !== undefined &&
    body.visibility !== 'PUBLIC' &&
    body.visibility !== 'PRIVATE'
  ) {
    return bad('Visibility must be PUBLIC or PRIVATE')
  }

  const oldArtKey = playlist.artKey
  let nextArtKey = playlist.artKey
  let nextArtPreset = playlist.artPreset
  const hasNewArtUpload =
    body.artKey !== undefined && typeof body.artKey === 'string' && body.artKey.trim().length > 0
  if (hasNewArtUpload) {
    const key = (body.artKey as string).trim()
    if (!keyBelongsTo(key, 'artwork', session.user.id)) return bad('Invalid artwork key')
    if (!(await objectExists(BUCKET_ARTWORK, key))) {
      return bad('Artwork upload not found — upload the file again')
    }
    nextArtKey = key
    nextArtPreset = null
  } else if (body.artKey !== undefined) {
    nextArtKey = null
  }
  if (body.artPreset !== undefined && !hasNewArtUpload) {
    if (body.artPreset === null || body.artPreset === '') {
      nextArtPreset = null
    } else if (typeof body.artPreset === 'string' && ARTWORK_PRESETS.has(body.artPreset)) {
      nextArtKey = null
      nextArtPreset = body.artPreset
    } else {
      return bad('Unknown artwork preset')
    }
  }

  const detailData: {
    title?: string
    description?: string | null
    artKey?: string | null
    artPreset?: string | null
    visibility?: 'PUBLIC' | 'PRIVATE'
    updatedAt?: Date
  } = {}
  if (body.title !== undefined) detailData.title = body.title.trim()
  if (body.description !== undefined) detailData.description = body.description?.trim() || null
  if (body.visibility !== undefined) detailData.visibility = body.visibility as 'PUBLIC' | 'PRIVATE'
  if (nextArtKey !== playlist.artKey) detailData.artKey = nextArtKey
  if (nextArtPreset !== playlist.artPreset) detailData.artPreset = nextArtPreset

  if (Object.keys(detailData).length > 0) {
    detailData.updatedAt = new Date()
    await prisma.playlist.update({ where: { id }, data: detailData })
  }
  if (
    oldArtKey &&
    oldArtKey !== nextArtKey &&
    keyBelongsTo(oldArtKey, 'artwork', session.user.id)
  ) {
    await deleteObject({ bucket: BUCKET_ARTWORK, key: oldArtKey }).catch(error =>
      console.error(`Could not delete playlist cover ${oldArtKey}:`, error)
    )
  }

  // ---- remove a beat (detached, not deleted) ----
  if (body.removeBeatId) {
    const beat = playlist.beats.find(b => b.id === body.removeBeatId)
    if (!beat) return bad('Beat is not in this playlist', 404)
    await prisma.beat.update({
      where: { id: beat.id },
      data: { playlistId: null, playlistPosition: null },
    })
  }

  // ---- add beats (own beats not already in this playlist; appended at the end) ----
  if (body.addBeatIds !== undefined) {
    if (!Array.isArray(body.addBeatIds) || body.addBeatIds.some(id => typeof id !== 'string')) {
      return bad('addBeatIds must be a list of beat ids')
    }
    const ids = Array.from(new Set(body.addBeatIds as string[]))
    if (ids.length > 0) {
      const owned = await prisma.beat.findMany({
        where: { id: { in: ids }, producerId: session.user.id },
        select: { id: true },
      })
      if (owned.length !== ids.length) return bad('One or more beats were not found')
      let nextPos = Math.max(-1, ...playlist.beats.map(b => b.playlistPosition ?? -1)) + 1
      const existingIds = new Set(playlist.beats.map(b => b.id))
      for (const beatId of ids) {
        if (existingIds.has(beatId)) continue
        await prisma.beat.update({
          where: { id: beatId },
          data: { playlistId: id, playlistPosition: nextPos++ },
        })
      }
    }
  }

  // ---- reorder ----
  if (Array.isArray(body.positions)) {
    for (const entry of body.positions) {
      const beatId = typeof entry.beatId === 'string' ? entry.beatId : null
      const position = typeof entry.position === 'number' && Number.isFinite(entry.position) ? Math.floor(entry.position) : null
      if (!beatId || position === null) return bad('Invalid positions payload')
      const beat = playlist.beats.find(b => b.id === beatId)
      if (!beat) return bad('Beat is not in this playlist', 404)
      await prisma.beat.update({
        where: { id: beatId },
        data: { playlistPosition: position },
      })
    }
  }

  // ---- bulk price change (same rules as PATCH /api/beats/[id]) ----
  const wantsPrice = body.price !== undefined
  const wantsExclusive = body.exclusivePrice !== undefined
  if (wantsPrice || wantsExclusive) {
    const minPaidPriceCents = await getMinPaidPriceCents()
    const price = wantsPrice ? Number(body.price) : (playlist.beats[0]?.price ?? 0)
    if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > MAX_PRICE_DOLLARS) {
      return bad(`Price must be between 0 and ${MAX_PRICE_DOLLARS}`)
    }
    // Prompt 19: enforced when the producer sets the price — playlists whose
    // beats sit under the minimum keep working until the price is touched
    if (wantsPrice && price > 0 && !meetsMinPaidPrice(Math.round(price * 100), minPaidPriceCents)) {
      return bad(paidPriceTooLowError(minPaidPriceCents))
    }

    let exclusivePriceCents: number | null
    if (!wantsExclusive) {
      exclusivePriceCents = null // untouched below when undefined handled per beat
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

    for (const beat of playlist.beats) {
      // per-beat exclusive: sold beats keep their current exclusive price
      const nextExclusive =
        exclusivePriceCents !== null && exclusivePriceCents !== undefined
          ? beat.exclusiveSold
            ? beat.exclusivePriceCents
            : exclusivePriceCents
          : exclusivePriceCents ?? beat.exclusivePriceCents
      const unchanged =
        beat.price === price && nextExclusive === beat.exclusivePriceCents
      if (unchanged) continue
      await prisma.beat.update({
        where: { id: beat.id },
        data: { price, exclusivePriceCents: nextExclusive },
      })
    }
  }

  const updated = await prisma.playlist.findUnique({
    where: { id },
    include: { beats: { orderBy: [{ playlistPosition: 'asc' }, { createdAt: 'asc' }], select: { id: true } } },
  })
  if (body.artKey !== undefined || body.artPreset !== undefined) {
    await clearPlaylistStoryClips(id, true)
  }

  return NextResponse.json({ playlist: updated })
}

/** Owner-only delete. Beats are detached automatically (SetNull) — the beats
 *  themselves stay live in the feed. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user?.id) return bad('Unauthorized', 401)
  if (session.user.role !== 'PRODUCER') return bad('Only producers own playlists', 403)

  const { id } = await ctx.params
  const loaded = await loadOwnedPlaylist(id, session.user.id)
  if (loaded.error) return loaded.error

  await clearPlaylistStoryClips(id, true)
  await prisma.playlist.delete({ where: { id } })

  // Delete the playlist cover object after the DB delete succeeds. Log, don't
  // crash, if the R2 delete fails.
  if (loaded.playlist.artKey && keyBelongsTo(loaded.playlist.artKey, 'artwork', session.user.id)) {
    try {
      await deleteObject({ bucket: BUCKET_ARTWORK, key: loaded.playlist.artKey })
    } catch (error) {
      console.error(`Could not delete playlist cover ${loaded.playlist.artKey}:`, error)
    }
  }

  return NextResponse.json({ ok: true })
}

