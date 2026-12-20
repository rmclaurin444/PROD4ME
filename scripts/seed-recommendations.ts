/**
 * Recommendation-system seed data.
 *
 *   node --env-file=.env scripts/seed-recommendations.ts
 *   node --env-file=.env scripts/seed-recommendations.ts --clean   (purge only)
 *
 * Creates 3 artist users (A: trap/drill, B: house/techno, C: ambient/lofi),
 * 2 producers, 30 beats across 6 tags (5 beats per tag; each beat carries 1-2
 * tags — the last two per group pair with the NEXT group), and a scripted
 * engagement history per user (likes/saves/plays + 1 skip + 1 producer
 * follow each). Beat and user vectors are rebuilt via lib/recommendations.
 *
 * The events deliberately leave 4 unseen beats per user carrying their
 * engaged tags — the signature stays testable (top-5 assertions).
 *
 * Checkout testing: set STRIPE_SANDBOX_ACCOUNT_ID to a Stripe sandbox
 * connected-account id (with stripe_transfers active) to seed rec-producer-1
 * ACTIVE. Unset leaves them NOT_STARTED and preserves any existing real account.
 */
import { existsSync } from 'node:fs'
import { prisma } from '../lib/prisma.ts'
import bcrypt from 'bcryptjs'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'

const FIXTURE_AUDIO_KEY = 'rec/fixture.wav'
const FAKE_STRIPE_ACCOUNT_ID = 'acct_dev_rec_producer_1'
const SANDBOX_ACCOUNT_ENV = 'STRIPE_SANDBOX_ACCOUNT_ID'

async function uploadFixtureAudio(): Promise<void> {
  if (!process.env.R2_ENDPOINT && existsSync('.env.local')) {
    try {
      process.loadEnvFile('.env.local')
    } catch {
      // .env.local is optional
    }
  }
  if (!process.env.R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    console.warn('Skipping fixture audio upload: R2 storage is not configured')
    return
  }
  try {
    // Load storage after env setup: storage.ts snapshots R2 config at import.
    const [{ BUCKET_AUDIO, putObject }, { makeSyntheticWav }] = await Promise.all([
      import('../lib/storage.ts'),
      import('../lib/dev-seed.ts'),
    ])
    const fixtureAudio = makeSyntheticWav(4242, 6)
    await putObject(BUCKET_AUDIO, FIXTURE_AUDIO_KEY, fixtureAudio, 'audio/wav')
    // Backfill the old key too so an existing local catalogue's presigned URLs play.
    await putObject(BUCKET_AUDIO, 'rec/fixture.mp3', fixtureAudio, 'audio/wav')
  } catch (err) {
    console.warn(`Fixture audio upload failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}

function fixturePeaks(seed: number, bars = 128): number[] {
  return Array.from({ length: bars }, (_, i) => {
    const wave = 0.28 + 0.55 * Math.abs(Math.sin((i + seed * 13) * 0.27))
    const pulse = i % 8 === 0 ? 0.12 : 0
    return Math.round(Math.min(1, wave + pulse) * 1000) / 1000
  })
}

const USER_PASSWORD = bcrypt.hashSync('password123', 10)

const TAG_NAMES = ['rec-trap', 'rec-drill', 'rec-house', 'rec-techno', 'rec-ambient', 'rec-lofi']

const PRODUCERS = [
  {
    email: 'rec-producer-1@prod4me.dev',
    name: 'Rec Producer One',
    bio: 'Recommendation fixture producer.',
  },
  {
    email: 'rec-producer-2@prod4me.dev',
    name: 'Rec Producer Two',
    bio: 'Recommendation fixture producer.',
  },
]

const USERS = [
  { email: 'rec-a@prod4me.dev', name: 'Rec Artist A', engagedTags: [TAG_NAMES[0]!, TAG_NAMES[1]!] },
  { email: 'rec-b@prod4me.dev', name: 'Rec Artist B', engagedTags: [TAG_NAMES[2]!, TAG_NAMES[3]!] },
  { email: 'rec-c@prod4me.dev', name: 'Rec Artist C', engagedTags: [TAG_NAMES[4]!, TAG_NAMES[5]!] },
]

type Spec = {
  type: 'LIKE' | 'SAVE' | 'PLAY_50' | 'SKIP' | 'FOLLOW_PRODUCER'
  g: number
  k: number
}[]

/** Scripted engagement per user. Indexes are (group, slot); the FOLLOW event
 *  always lands on the user's second engaged-group pure beat by producer 2. */
function engagementSpecFor(userIndex: number, groupOffset: number): Spec {
  const g0 = groupOffset
  const g1 = (groupOffset + 1) % 6
  const g2 = (groupOffset + 2) % 6
  const g3 = (groupOffset + 3) % 6
  const g4 = (groupOffset + 4) % 6
  return [
    { type: 'LIKE', g: g0, k: 1 },
    { type: 'LIKE', g: g0, k: 2 },
    { type: 'LIKE', g: g1, k: 0 },
    { type: 'LIKE', g: g1, k: 1 },
    { type: 'LIKE', g: g1, k: 2 },
    { type: 'SAVE', g: g2, k: 0 },
    { type: 'PLAY_50', g: g3, k: 0 },
    { type: 'SKIP', g: g4, k: 1 },
  ]
}

export async function seedRecommendations(): Promise<void> {
  // Documented command loads .env; local optional values such as
  // STRIPE_SANDBOX_ACCOUNT_ID and R2 creds live in .env.local.
  if (existsSync('.env.local')) {
    try {
      process.loadEnvFile('.env.local')
    } catch {
      // .env.local is optional
    }
  }
  // Preserve a real connected account across reseeds. Cleanup deletes the
  // fixture users, so capture their Stripe state before deleting them.
  const existingProducers = await prisma.user.findMany({
    where: { email: { in: PRODUCERS.map(p => p.email) } },
    select: { email: true, stripeAccountId: true, payoutsStatus: true },
  })
  const existingByEmail = new Map(existingProducers.map(p => [p.email, p]))
  await cleanup()

  // Fixture audio used by all 30 recommendation beats. Upload once so every
  // presigned audio URL resolves (previously beats pointed at a missing key).
  await uploadFixtureAudio()

  const sandboxAccountId = process.env[SANDBOX_ACCOUNT_ENV]?.trim() || null
  if (!sandboxAccountId) {
    console.warn(
      `[seed] ${SANDBOX_ACCOUNT_ENV} is not set. rec-producer-1 will be NOT_STARTED with no Stripe account; ` +
        'set it to a Stripe sandbox connected-account id to enable checkout in local testing.'
    )
  }

  // producers
  const producerIds: string[] = []
  let rIdx = 0
  for (const producer of PRODUCERS) {
    rIdx += 1
    const existing = existingByEmail.get(producer.email)
    const existingReal =
      existing?.stripeAccountId && existing.stripeAccountId !== FAKE_STRIPE_ACCOUNT_ID
        ? existing
        : null
    const stripeAccountId =
      existingReal?.stripeAccountId ?? (rIdx === 1 ? sandboxAccountId : null)
    const payoutsStatus = existingReal
      ? existingReal.payoutsStatus
      : stripeAccountId
        ? ('ACTIVE' as const)
        : ('NOT_STARTED' as const)
    const user = await prisma.user.upsert({
      where: { email: producer.email },
      update: {},
      create: {
        email: producer.email,
        name: producer.name,
        username: `rec_producer_${rIdx}`,
        password: USER_PASSWORD,
        role: 'PRODUCER',
        bio: producer.bio,
        emailVerifiedAt: new Date(),
        stripeAccountId,
        payoutsStatus,
      },
    })
    producerIds.push(user.id)
  }

  // tags
  const tagRows = []
  for (const name of TAG_NAMES) {
    tagRows.push(await prisma.tag.create({ data: { name, slug: `rec-${name}` } }))
  }

  // 30 beats: group g gets 5 beats; last two carry the group + next group
  const beatIds: string[] = []
  const beatsByPosition = new Map<string, string>() // `G{g}K{k}` -> beat id
  for (let g = 0; g < 6; g++) {
    for (let k = 0; k < 5; k++) {
      const tagIds = k < 3 ? [tagRows[g]!] : [tagRows[g]!, tagRows[(g + 1) % 6]!]
      const soldExclusive = g === 3 && k === 1 // one sold techno beat (exclusion test)
      const beat = await prisma.beat.create({
        data: {
          title: `Rec Beat G${g}K${k}`,
          audioKey: FIXTURE_AUDIO_KEY,
          durationSec: 6,
          peaks: fixturePeaks(g * 5 + k),
          price: 19,
          bpm: 80 + g * 8,
          musicalKey: ['A minor', 'C minor', 'E minor', 'F# minor', 'G minor', 'B minor'][g]!,
          producerId: producerIds[k % producerIds.length]!,
          tags: { connect: tagIds.map(tag => ({ id: tag.id })) },
          exclusiveSold: soldExclusive,
          exclusivePriceCents: soldExclusive ? 49900 : null,
        },
      })
      beatIds.push(beat.id)
      beatsByPosition.set(`G${g}K${k}`, beat.id)
    }
  }

  for (const beatId of beatIds) {
    await rebuildBeatVector(beatId)
  }

  // scripted engagement for the three viewers
  for (let u = 0; u < USERS.length; u++) {
    const spec = USERS[u]!
    const artist = await prisma.user.create({
      data: {
        email: spec.email,
        name: spec.name,
        password: USER_PASSWORD,
        username: `rec_viewer_${u + 1}`,
        role: 'ARTIST',
        bio: 'Recommendation fixture artist.',
        emailVerifiedAt: new Date(),
      },
    })

    for (const event of engagementSpecFor(u, u * 2)) {
      const beatId = beatsByPosition.get(`G${event.g}K${event.k}`)
      if (!beatId) throw new Error(`missing beat for G${event.g}K${event.k}`)
      await prisma.engagementEvent.create({
        data: { userId: artist.id, beatId, type: event.type },
      })
    }

    // the one follow: producer 2, on the user's second engaged-group beat
    const followBeatId = beatsByPosition.get(`G${(u * 2 + 1) % 6}K2`)!
    await prisma.engagementEvent.create({
      data: { userId: artist.id, beatId: followBeatId, type: 'FOLLOW_PRODUCER' },
    })

    await rebuildUserVector(artist.id)
  }
}

async function cleanup() {
  // ONLY rec fixtures — do not touch the real seeded producers/@test accounts
  await prisma.user.deleteMany({ where: { email: { startsWith: 'rec-' } } })
  await prisma.tag.deleteMany({ where: { slug: { startsWith: 'rec-' } } })
}

const isDirectRun = process.argv[1]?.includes('seed-recommendations')
if (isDirectRun) {
  const cleanOnly = process.argv.includes('--clean')

  const run = cleanOnly
    ? cleanup().then(() => {
        console.log('Recommendation fixtures purged (rec-* users, beats, rec-* tags).')
      })
    : seedRecommendations().then(() => {
        console.log('Recommendation seed complete: 3 viewers, 2 producers, 30 beats, 6 tags.')
        console.log('Logins: rec-a@prod4me.dev, rec-b@prod4me.dev, rec-c@prod4me.dev (password: password123)')
      })

  run
    .catch(e => {
      console.error('Seed failed:', e)
      process.exit(1)
    })
    .finally(async () => {
      await prisma.$disconnect()
    })
}
