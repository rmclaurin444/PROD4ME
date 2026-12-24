// Local-only reset for the playlist cover inheritance + beat/playlist editor test round.
// Run: node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/editor-setup.mjs
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

const PRODUCERS = ['nadia', 'ines', 'amelie', 'arjun']
const ARTISTS = ['paul', 'tom']

function assertLocalDb() {
  const raw = process.env.DATABASE_URL || ''
  const host = new URL(raw).hostname
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`Refusing to modify non-local database host: ${host}`)
  }
}

function envEmail(prefix, persona) {
  const key = `WAT_${prefix}_${persona.toUpperCase()}_EMAIL`
  const email = process.env[key]
  if (!email) throw new Error(`Missing ${key} in web-agent-testers/accounts.env`)
  return email
}

const NOW = Date.now()
const ago = (mins) => new Date(NOW - mins * 60 * 1000)

async function main() {
  assertLocalDb()

  const accounts = {}
  for (const p of [...PRODUCERS, ...ARTISTS]) {
    const email = envEmail('PROFILE', p)
    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) throw new Error(`Missing account ${email}; run profile-setup first`)
    accounts[p] = user
  }
  const testerIds = [...PRODUCERS, ...ARTISTS].map(p => accounts[p].id)

  // Stable read-only producer profile for visitor personas (never edited by testers).
  const windowUser = await prisma.user.upsert({
    where: { email: 'wat.editor.window@example.com' },
    create: {
      email: 'wat.editor.window@example.com',
      username: 'wat_window',
      name: 'Window Producer',
      role: 'PRODUCER',
      emailVerifiedAt: new Date(),
      theme: 'acid',
      bio: 'Stable public/private profile for visitor tests.',
    },
    update: {
      username: 'wat_window',
      name: 'Window Producer',
      role: 'PRODUCER',
      emailVerifiedAt: new Date(),
      theme: 'acid',
      bio: 'Stable public/private profile for visitor tests.',
    },
  })
  accounts.window = windowUser
  testerIds.push(windowUser.id)

  // Need a template beat from the seed data before deleting the test accounts' beats.
  const template = await prisma.beat.findFirst({
    where: { producerId: { notIn: testerIds } },
    orderBy: { createdAt: 'asc' },
  })
  if (!template) throw new Error('No seed beat found as an audio template')

  // Wipe local editor-round data (only local DB).
  await prisma.rateLimit.deleteMany({})
  await prisma.license.deleteMany({})
  await prisma.payment.deleteMany({})
  await prisma.payout.deleteMany({})
  await prisma.offer.deleteMany({})
  await prisma.message.deleteMany({})
  await prisma.conversation.deleteMany({})
  await prisma.block.deleteMany({})
  await prisma.playlist.deleteMany({})
  await prisma.beat.deleteMany({ where: { producerId: { in: testerIds } } })
  await prisma.engagementEvent.deleteMany({ where: { beatId: { in: [] } } })

  const out = {}

  for (const persona of PRODUCERS) {
    const producer = accounts[persona]

    const coverPack = await prisma.playlist.create({
      data: {
        producerId: producer.id,
        title: `${persona} Cover Test Pack`,
        description: 'Public playlist. Beats with no artwork inherit this cover.',
        artPreset: 'neon',
        visibility: 'PUBLIC',
      },
    })
    const privateDrafts = await prisma.playlist.create({
      data: {
        producerId: producer.id,
        title: `${persona} Private Drafts`,
        description: 'Owner-only playlist.',
        artPreset: 'violet',
        visibility: 'PRIVATE',
      },
    })

    const meta = {
      audioKey: template.audioKey,
      peaks: template.peaks ?? undefined,
      durationSec: template.durationSec,
      bpm: template.bpm,
      musicalKey: template.musicalKey,
    }

    const makeBeat = (data) =>
      prisma.beat.create({
        data: {
          producerId: producer.id,
          ...meta,
          ...data,
        },
      })

    const free = await makeBeat({
      title: `${persona} Free Beat`,
      price: 0,
      artKey: null,
      artPreset: null,
      visibility: 'PUBLIC',
      playlistId: coverPack.id,
      playlistPosition: 0,
      streams: 120,
    })
    const paid = await makeBeat({
      title: `${persona} Paid Beat`,
      price: 25,
      exclusivePriceCents: 5000,
      artKey: null,
      artPreset: 'ember',
      visibility: 'PUBLIC',
      playlistId: coverPack.id,
      playlistPosition: 1,
      streams: 80,
    })
    const hiddenInPublic = await makeBeat({
      title: `${persona} Secret Work`,
      price: 0,
      artKey: null,
      artPreset: null,
      visibility: 'PRIVATE',
      playlistId: coverPack.id,
      playlistPosition: 2,
      streams: 5,
    })
    const privateBeat = await makeBeat({
      title: `${persona} Private Beat`,
      price: 0,
      artKey: null,
      artPreset: 'acid',
      visibility: 'PRIVATE',
      playlistId: privateDrafts.id,
      playlistPosition: 0,
      streams: 1,
    })
    const sold = await makeBeat({
      title: `${persona} Sold Exclusive`,
      price: 20,
      exclusivePriceCents: 4000,
      exclusiveSold: true,
      artKey: null,
      artPreset: 'sunset',
      visibility: 'PUBLIC',
      streams: 60,
    })
    const loose = await makeBeat({
      title: `${persona} Draft Single`,
      price: 0,
      artKey: null,
      artPreset: null,
      visibility: 'PUBLIC',
      streams: 3,
    })

    await prisma.user.update({
      where: { id: producer.id },
      data: { notificationsSeenAt: ago(60 * 24 * 7) },
    })

    out[persona] = {
      username: producer.username,
      playlists: { public: coverPack.id, private: privateDrafts.id },
      beats: { free: free.id, paid: paid.id, hidden: hiddenInPublic.id, private: privateBeat.id, sold: sold.id, loose: loose.id },
    }
  }

  // Stable visitor target profile: public/private beats, public/private playlists, inherited covers.
  {
    const meta = {
      audioKey: template.audioKey,
      peaks: template.peaks ?? undefined,
      durationSec: template.durationSec,
      bpm: template.bpm,
      musicalKey: template.musicalKey,
    }
    const wUser = accounts.window
    const wPublicPack = await prisma.playlist.create({
      data: {
        producerId: wUser.id,
        title: 'Window Public Pack',
        description: 'Public playlist with one hidden beat.',
        artPreset: 'neon',
        visibility: 'PUBLIC',
      },
    })
    const wPrivatePack = await prisma.playlist.create({
      data: {
        producerId: wUser.id,
        title: 'Window Private Pack',
        description: 'Hidden from visitors.',
        artPreset: 'violet',
        visibility: 'PRIVATE',
      },
    })
    const wFree = await prisma.beat.create({
      data: {
        producerId: wUser.id,
        ...meta,
        title: 'Window Free Beat',
        price: 0,
        artKey: null,
        artPreset: null,
        visibility: 'PUBLIC',
        playlistId: wPublicPack.id,
        playlistPosition: 0,
        streams: 100,
      },
    })
    const wOwn = await prisma.beat.create({
      data: {
        producerId: wUser.id,
        ...meta,
        title: 'Window Own Art Beat',
        price: 0,
        artKey: null,
        artPreset: 'ember',
        visibility: 'PUBLIC',
        playlistId: wPublicPack.id,
        playlistPosition: 1,
        streams: 50,
      },
    })
    const wHidden = await prisma.beat.create({
      data: {
        producerId: wUser.id,
        ...meta,
        title: 'Window Hidden Beat',
        price: 0,
        artKey: null,
        artPreset: null,
        visibility: 'PRIVATE',
        playlistId: wPublicPack.id,
        playlistPosition: 2,
        streams: 2,
      },
    })
    const wPriv = await prisma.beat.create({
      data: {
        producerId: wUser.id,
        ...meta,
        title: 'Window Private Beat',
        price: 0,
        artKey: null,
        artPreset: 'acid',
        visibility: 'PRIVATE',
        playlistId: wPrivatePack.id,
        playlistPosition: 0,
        streams: 1,
      },
    })
    const wLoose = await prisma.beat.create({
      data: {
        producerId: wUser.id,
        ...meta,
        title: 'Window Loose Beat',
        price: 0,
        artKey: null,
        artPreset: null,
        visibility: 'PUBLIC',
        streams: 3,
      },
    })
    out.window = {
      username: wUser.username,
      beats: { free: wFree.id, own: wOwn.id, hidden: wHidden.id, priv: wPriv.id, loose: wLoose.id },
    }
  }

  // Artists only need clean visitor accounts (their own profile has no producer edit controls).
  for (const persona of ARTISTS) {
    await prisma.user.update({
      where: { id: accounts[persona].id },
      data: { notificationsSeenAt: ago(60 * 24 * 7) },
    })
    out[persona] = { username: accounts[persona].username }
  }

  console.log(JSON.stringify(out, null, 2))
  console.log('editor setup complete (local DB only)')
}

main()
  .catch((e) => {
    console.error('editor setup failed:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
