// Local-only setup for the PROD4ME inbox + producer dashboard test round.
// Re-seeds offers, notifications, conversations, payouts, playlists and beat
// pricing for the existing profile test accounts. Refuses any non-local DB.
// Run: node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/inbox-dashboard-setup.mjs

import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

function assertLocalDb() {
  const raw = process.env.DATABASE_URL || ''
  const host = new URL(raw).hostname
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`Refusing to modify non-local database host: ${host}`)
  }
}

const PRODUCERS = ['nadia', 'ines', 'amelie', 'arjun']
const ARTISTS = ['paul', 'tom']

function envEmail(prefix, persona) {
  const key = `WAT_${prefix}_${persona.toUpperCase()}_EMAIL`
  const email = process.env[key]
  if (!email) throw new Error(`Missing ${key} in web-agent-testers/accounts.env`)
  return email
}

const NOW = Date.now()
const ago = (mins) => new Date(NOW - mins * 60 * 1000)
const ahead = (hours) => new Date(NOW + hours * 60 * 60 * 1000)

async function main() {
  assertLocalDb()

  const accounts = {}
  for (const p of [...PRODUCERS, ...ARTISTS]) {
    const email = envEmail('PROFILE', p)
    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) throw new Error(`Missing account ${email}; run profile-setup first`)
    accounts[p] = user
  }

  // Non-tester producer accounts used for artist-side offers / shared beats.
  for (const p of ['nadia', 'ines', 'amelie', 'tom']) {
    const email = envEmail('TARGET', p)
    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) throw new Error(`Missing target account ${email}`)
    accounts[`${p}Target`] = user
  }

  // ── wipe previous inbox/dashboard data (local DB only) ───────────────────
  await prisma.rateLimit.deleteMany({})
  await prisma.license.deleteMany({})
  await prisma.payment.deleteMany({})
  await prisma.payout.deleteMany({})
  await prisma.offer.deleteMany({})
  await prisma.message.deleteMany({})
  await prisma.conversation.deleteMany({})
  await prisma.block.deleteMany({})
  const testerIds = [...PRODUCERS, ...ARTISTS].map((p) => accounts[p].id)
  await prisma.follow.deleteMany({ where: { followingId: { in: testerIds } } })
  await prisma.engagementEvent.deleteMany({
    where: { beat: { producerId: { in: testerIds } } },
  })

  // ── actor accounts (never log in; only create activity) ──────────────────
  const actorDefs = [
    ['aria', 'Aria Stone', 'wx_aria'],
    ['benji', 'Benji Cole', 'wx_benji'],
    ['cleo', 'Cleo Hart', 'wx_cleo'],
    ['dex', 'Dex Rivers', 'wx_dex'],
  ]
  const actors = []
  for (const [key, name, username] of actorDefs) {
    const email = `inbox.actor.${key}@example.com`
    const actor = await prisma.user.upsert({
      where: { email },
      create: { email, username, name, role: 'ARTIST', emailVerifiedAt: ago(5000) },
      update: { username, name, role: 'ARTIST', emailVerifiedAt: ago(5000) },
    })
    actors.push(actor)
  }

  const templateBeat = await prisma.beat.findFirst({ orderBy: { createdAt: 'asc' } })
  if (!templateBeat) throw new Error('No existing beat found to copy audio metadata from')

  async function ensurePlaylist(producer, beats) {
    const existing = await prisma.playlist.findFirst({ where: { producerId: producer.id } })
    let pl = existing
    if (!pl) {
      pl = await prisma.playlist.create({
        data: {
          producerId: producer.id,
          title: `${producer.name.split(' ')[0]} Dashboard Pack`,
          description: 'Playlist edit test: change title, cover or beats.',
          artPreset: templateBeat.artPreset,
        },
      })
    }
    const ordered = beats.slice(0, 2)
    for (let i = 0; i < ordered.length; i++) {
      await prisma.beat.update({
        where: { id: ordered[i].id },
        data: { playlistId: pl.id, playlistPosition: i },
      })
    }
    return pl
  }

  async function ensureExtraBeat(producer, title, data) {
    const existing = await prisma.beat.findFirst({
      where: { producerId: producer.id, title },
    })
    if (existing) {
      return prisma.beat.update({ where: { id: existing.id }, data })
    }
    return prisma.beat.create({
      data: {
        title,
        bpm: templateBeat.bpm,
        musicalKey: templateBeat.musicalKey,
        audioKey: templateBeat.audioKey,
        artPreset: templateBeat.artPreset,
        peaks: templateBeat.peaks ?? undefined,
        durationSec: templateBeat.durationSec,
        producerId: producer.id,
        ...data,
      },
    })
  }

  async function seedConversation(userA, userB, messages, opts = {}) {
    const conv = await prisma.conversation.create({
      data: {
        lastMessageAt: messages[messages.length - 1].at,
        participants: {
          create: [
            { userId: userA.id, lastReadAt: opts.aRead ?? null },
            { userId: userB.id, lastReadAt: opts.bRead ?? null },
          ],
        },
      },
    })
    for (const m of messages) {
      await prisma.message.create({
        data: {
          conversationId: conv.id,
          senderId: m.from === 'a' ? userA.id : userB.id,
          body: m.body,
          beatId: m.beatId ?? null,
          createdAt: m.at,
        },
      })
    }
    return conv
  }

  const result = { producers: {}, artists: {} }

  // ── producer scenarios ───────────────────────────────────────────────────
  for (const persona of PRODUCERS) {
    const producer = accounts[persona]
    const existingBeats = await prisma.beat.findMany({
      where: { producerId: producer.id },
      orderBy: { createdAt: 'asc' },
    })
    if (existingBeats.length < 3) throw new Error(`${persona} needs 3 beats for setup`)
    const [b1, b2, b3] = existingBeats

    // Pricing + streams: normal paid, exclusive price, free, sold-exclusive, below-minimum.
    await prisma.beat.update({
      where: { id: b1.id },
      data: { price: 25, exclusivePriceCents: 5000, exclusiveSold: false, streams: 1250 },
    })
    await prisma.beat.update({
      where: { id: b2.id },
      data: { price: 40, exclusivePriceCents: 8000, exclusiveSold: false, streams: 340 },
    })
    await prisma.beat.update({
      where: { id: b3.id },
      data: { price: 0, exclusivePriceCents: null, exclusiveSold: false, streams: 0 },
    })
    const soldBeat = await ensureExtraBeat(producer, `${persona} Sold Exclusive Beat`, {
      price: 20,
      exclusivePriceCents: 4000,
      exclusiveSold: true,
      streams: 77,
    })
    const lowBeat = await ensureExtraBeat(producer, `${persona} Low Price Beat`, {
      price: 3,
      exclusivePriceCents: null,
      exclusiveSold: false,
      streams: 5,
    })

    await ensurePlaylist(producer, [b1, b3])

    // One direct license on b1 → "Licensed to artists" + LICENSE notification.
    await prisma.license.create({
      data: {
        beatId: b1.id,
        artistId: actors[3].id,
        licenseType: 'NON_EXCLUSIVE',
        pricePaidCents: 2500,
        createdAt: ago(180),
      },
    })

    const baseOffer = {
      producerId: producer.id,
      licenseType: 'NON_EXCLUSIVE',
    }

    // Reject/counter/accept test pool: three PENDING offers on b1 and b2.
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b1.id,
        artistId: actors[0].id,
        listingPriceCents: 2500,
        amountCents: 1800,
        message: 'Can I license this for my next single?',
        status: 'PENDING',
        expiresAt: ahead(48),
        createdAt: ago(70),
        updatedAt: ago(70),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b1.id,
        artistId: actors[1].id,
        listingPriceCents: 2500,
        amountCents: 1500,
        status: 'PENDING',
        expiresAt: ahead(48),
        createdAt: ago(55),
        updatedAt: ago(55),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b2.id,
        artistId: actors[2].id,
        listingPriceCents: 4000,
        amountCents: 3000,
        message: 'Would you bundle the stems too?',
        status: 'PENDING',
        expiresAt: ahead(48),
        createdAt: ago(40),
        updatedAt: ago(40),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b1.id,
        artistId: actors[3].id,
        listingPriceCents: 2500,
        amountCents: 1000,
        counterAmountCents: 1800,
        counterMessage: 'Meet me at $18?',
        status: 'COUNTERED',
        expiresAt: ahead(24),
        createdAt: ago(300),
        updatedAt: ago(240),
      },
    })
    // Artist accepted the producer's counter → waiting for the artist to pay.
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b2.id,
        artistId: actors[1].id,
        listingPriceCents: 4000,
        amountCents: 3500,
        counterAmountCents: 4000,
        agreedAmountCents: 4000,
        status: 'AWAITING_PAYMENT',
        expiresAt: ahead(24),
        createdAt: ago(420),
        updatedAt: ago(200),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b2.id,
        artistId: actors[0].id,
        listingPriceCents: 4000,
        amountCents: 3600,
        agreedAmountCents: 3600,
        status: 'PAID',
        expiresAt: null,
        createdAt: ago(600),
        updatedAt: ago(520),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b1.id,
        artistId: actors[2].id,
        listingPriceCents: 2500,
        amountCents: 900,
        counterAmountCents: 1500,
        counterMessage: 'I can do $15.',
        status: 'DECLINED',
        expiresAt: null,
        createdAt: ago(900),
        updatedAt: ago(800),
      },
    })
    await prisma.offer.create({
      data: {
        ...baseOffer,
        beatId: b2.id,
        artistId: actors[3].id,
        listingPriceCents: 4000,
        amountCents: 1100,
        counterAmountCents: 1600,
        counterMessage: 'How about $16?',
        status: 'EXPIRED',
        expiresAt: null,
        createdAt: ago(1400),
        updatedAt: ago(1300),
      },
    })

    // Payout notifications/history rows (no Stripe call involved).
    await prisma.payout.createMany({
      data: [
        {
          producerId: producer.id,
          stripePayoutId: `po_wat_${persona}_paid`,
          amountCents: 2000,
          currency: 'usd',
          method: 'STANDARD',
          status: 'PAID',
          arrivalDate: ago(1000),
          bankLast4: '4242',
          createdAt: ago(1700),
          updatedAt: ago(1000),
        },
        {
          producerId: producer.id,
          stripePayoutId: `po_wat_${persona}_failed`,
          amountCents: 1500,
          currency: 'usd',
          method: 'STANDARD',
          status: 'FAILED',
          failureMessage: 'Your bank rejected the payout.',
          bankLast4: '4242',
          createdAt: ago(2500),
          updatedAt: ago(2300),
        },
      ],
    })

    // Engagement + follow notifications.
    const engagement = [
      ['LIKE', actors[0], 96],
      ['LIKE', actors[1], 94],
      ['SAVE', actors[2], 90],
      ['COMMENT', actors[3], 84],
      ['SHARE', actors[0], 78],
    ]
    for (const [type, actor, mins] of engagement) {
      await prisma.engagementEvent.create({
        data: { userId: actor.id, beatId: b1.id, type, createdAt: ago(mins) },
      })
    }
    for (let i = 0; i < 2; i++) {
      await prisma.follow.create({
        data: { followerId: actors[i].id, followingId: producer.id, createdAt: ago(45 + i) },
      })
    }

    // Conversations: 2 unread from actor0, 1 read where producer spoke last, 1 unread beat share.
    await seedConversation(
      producer,
      actors[0],
      [
        { from: 'b', body: 'Hey, loved the new beat pack.', at: ago(60) },
        { from: 'b', body: 'Is the exclusive still open?', at: ago(32) },
      ],
      { aRead: ago(90), bRead: ahead(1) }
    )
    await seedConversation(
      producer,
      actors[1],
      [
        { from: 'b', body: 'Can you send a custom loop?', at: ago(180) },
        { from: 'a', body: 'Sounds good, send it over.', at: ago(120) },
      ],
      { aRead: ahead(1), bRead: ahead(1) }
    )
    await seedConversation(
      producer,
      actors[2],
      [
        { from: 'b', body: 'This one fits my tape perfectly.', beatId: b1.id, at: ago(18) },
      ],
      { aRead: ago(30), bRead: ahead(1) }
    )

    await prisma.user.update({
      where: { id: producer.id },
      data: { notificationsSeenAt: ago(60 * 24 * 7) },
    })

    result.producers[persona] = {
      username: producer.username,
      beats: { b1: b1.id, b2: b2.id, b3: b3.id, sold: soldBeat.id, low: lowBeat.id },
      offers: 8,
      conversations: 3,
      unreadMessages: 3,
    }
  }

  // ── artist scenarios (paul, tom) ─────────────────────────────────────────
  const artistSetup = {
    paul: {
      producerTarget: accounts.nadiaTarget,
      producerTarget2: accounts.inesTarget,
      sharedBeat: null,
    },
    tom: {
      producerTarget: accounts.amelieTarget,
      producerTarget2: accounts.tomTarget,
      sharedBeat: null,
    },
  }

  for (const persona of ARTISTS) {
    const artist = accounts[persona]
    const cfg = artistSetup[persona]
    const beatsA = await prisma.beat.findMany({
      where: { producerId: cfg.producerTarget.id },
      orderBy: { createdAt: 'asc' },
    })
    const beatsB = await prisma.beat.findMany({
      where: { producerId: cfg.producerTarget2.id },
      orderBy: { createdAt: 'asc' },
    })
    const pa = beatsA[0]
    const pb = beatsA[1] || beatsA[0]
    const pc = beatsB[0]
    const pd = beatsB[1] || beatsB[0]
    if (!pa || !pc) throw new Error(`Missing target beats for artist ${persona}`)

    const artistOffer = (producerId, beatId, listing, data) => ({
      producerId,
      beatId,
      artistId: artist.id,
      licenseType: 'NON_EXCLUSIVE',
      listingPriceCents: listing,
      ...data,
    })

    // Producer countered → artist can ACCEPT COUNTER / DECLINE.
    await prisma.offer.create({
      data: artistOffer(
        cfg.producerTarget.id,
        pa.id,
        250000,
        {
          amountCents: 5000,
          counterAmountCents: 7500,
          counterMessage: 'I can do $75 for it.',
          status: 'COUNTERED',
          expiresAt: ahead(24),
          createdAt: ago(260),
          updatedAt: ago(200),
        }
      ),
    })
    // Producer declined → OFFER_DECLINED notification.
    await prisma.offer.create({
      data: artistOffer(cfg.producerTarget.id, pb.id, 250000, {
        amountCents: 5000,
        status: 'DECLINED',
        expiresAt: null,
        createdAt: ago(800),
        updatedAt: ago(700),
      }),
    })
    // Producer accepted artist's offer → awaiting payment (Pay Now).
    await prisma.offer.create({
      data: artistOffer(cfg.producerTarget2.id, pc.id, 250000, {
        amountCents: 6000,
        counterAmountCents: 7000,
        agreedAmountCents: 7000,
        status: 'AWAITING_PAYMENT',
        expiresAt: ahead(24),
        createdAt: ago(150),
        updatedAt: ago(100),
      }),
    })
    // Expired offer after a counter.
    await prisma.offer.create({
      data: artistOffer(cfg.producerTarget2.id, pd.id, 250000, {
        amountCents: 5500,
        counterAmountCents: 8000,
        status: 'EXPIRED',
        expiresAt: null,
        createdAt: ago(1600),
        updatedAt: ago(1500),
      }),
    })
    // Paid offer → Completed history.
    await prisma.offer.create({
      data: artistOffer(cfg.producerTarget2.id, pd.id, 250000, {
        amountCents: 6000,
        agreedAmountCents: 6000,
        status: 'PAID',
        expiresAt: null,
        createdAt: ago(2000),
        updatedAt: ago(1900),
      }),
    })

    for (let i = 0; i < 3; i++) {
      await prisma.follow.create({
        data: { followerId: actors[i].id, followingId: artist.id, createdAt: ago(120 + i * 20) },
      })
    }

    const sharedBeatId = pa.id
    await seedConversation(
      artist,
      actors[1],
      [
        { from: 'b', body: 'Yo, check this beat out.', beatId: sharedBeatId, at: ago(44) },
        { from: 'b', body: 'Think it fits your style?', at: ago(30) },
      ],
      { aRead: ago(60), bRead: ahead(1) }
    )
    await seedConversation(
      artist,
      actors[2],
      [
        { from: 'b', body: 'Can we trade stems?', at: ago(300) },
        { from: 'a', body: 'Sure, I will send them later.', at: ago(250) },
      ],
      { aRead: ahead(1), bRead: ahead(1) }
    )

    await prisma.user.update({
      where: { id: artist.id },
      data: { notificationsSeenAt: ago(60 * 24 * 7) },
    })

    result.artists[persona] = {
      username: artist.username,
      offers: 5,
      conversations: 2,
      unreadMessages: 2,
    }
  }

  console.log(JSON.stringify(result, null, 2))
  console.log('inbox/dashboard setup complete (local DB only)')
}

main()
  .catch((e) => {
    console.error('inbox-dashboard setup failed:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
