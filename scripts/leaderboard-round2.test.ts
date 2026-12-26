/**
 * Round-2 fix 3: leaderboard tie/listener semantics and concurrent refreshes.
 * Run against a disposable migrated database:
 *   DATABASE_URL=<url> node --env-file=.env --test scripts/leaderboard-round2.test.ts
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import { scoreWeek } from '../lib/leaderboard/score.ts'
import { refreshLiveLeaderboard } from '../lib/leaderboard/live.ts'
import { weekStartFor } from '../lib/leaderboard/week.ts'

const stamp = Date.now().toString(36)
const prefix = `lb2-${stamp}-`
const old = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000)
const now = new Date()

async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } }).catch(() => {})
  await prisma.liveLeaderboardEntry.deleteMany({}).catch(() => {})
}
await cleanup()

const makeUser = (role: 'PRODUCER' | 'ARTIST', suffix: string, createdAt = old) =>
  prisma.user.create({
    data: {
      email: `${prefix}${suffix}@test.dev`,
      username: `${prefix}${suffix}`.replace(/[^a-z0-9_]/gi, '_').slice(0, 28),
      name: `LB ${suffix}`,
      role,
      createdAt,
    },
  })

const p1 = await makeUser('PRODUCER', 'p1', new Date(old.getTime() - 60_000))
const p2 = await makeUser('PRODUCER', 'p2', old)
const a1 = await makeUser('ARTIST', 'a1')
const a2 = await makeUser('ARTIST', 'a2')
const a3 = await makeUser('ARTIST', 'a3')
const a4 = await makeUser('ARTIST', 'a4')
const a5 = await makeUser('ARTIST', 'a5')

const beat1 = await prisma.beat.create({
  data: { title: `${prefix}b1`, audioKey: 'lb2/none.mp3', price: 10, producerId: p1.id },
})
const beat2 = await prisma.beat.create({
  data: { title: `${prefix}b2`, audioKey: 'lb2/none.mp3', price: 10, producerId: p2.id },
})

async function event(userId: string, beatId: string, type: 'STREAM' | 'LIKE' | 'LISTEN') {
  await prisma.engagementEvent.create({ data: { userId, beatId, type, createdAt: now } })
}

// B1: 2 streams (2 pts) + free claim + paid claim (2 purchases * 2 = 4 pts) = 6
await event(a1.id, beat1.id, 'STREAM')
await event(a2.id, beat1.id, 'STREAM')
await prisma.license.create({
  data: { beatId: beat1.id, artistId: a4.id, licenseType: 'NON_EXCLUSIVE', pricePaidCents: 0 },
})
const payment = await prisma.payment.create({
  data: {
    stripeSessionId: `cs_test_${prefix}`,
    amountCents: 1000,
    status: 'SUCCEEDED',
    beatId: beat1.id,
    artistId: a5.id,
    licenseType: 'NON_EXCLUSIVE',
    producerId: p1.id,
  },
})
await prisma.license.create({
  data: {
    beatId: beat1.id,
    artistId: a5.id,
    licenseType: 'NON_EXCLUSIVE',
    pricePaidCents: 1000,
    paymentId: payment.id,
  },
})

// B2: 1 stream + 1 like (4 pts) + paid claim (2 pts) = 6; extra LISTENs make
// producer/beat event-listener counts larger without changing the score.
await event(a3.id, beat2.id, 'STREAM')
await event(a3.id, beat2.id, 'LIKE')
await event(a1.id, beat2.id, 'LISTEN')
await event(a2.id, beat2.id, 'LISTEN')
const payment2 = await prisma.payment.create({
  data: {
    stripeSessionId: `cs_test2_${prefix}`,
    amountCents: 1000,
    status: 'SUCCEEDED',
    beatId: beat2.id,
    artistId: a4.id,
    licenseType: 'NON_EXCLUSIVE',
    producerId: p2.id,
  },
})
await prisma.license.create({
  data: {
    beatId: beat2.id,
    artistId: a4.id,
    licenseType: 'NON_EXCLUSIVE',
    pricePaidCents: 1000,
    paymentId: payment2.id,
  },
})

after(async () => {
  await cleanup()
  await prisma.$disconnect()
})

test('ties, paid licenses and free claims keep score, listener and order semantics', async () => {
  const weekStart = weekStartFor(now)
  const scored = await scoreWeek(weekStart, { excludeDev: false })
  const beats = scored.beats.filter(row => [beat1.id, beat2.id].includes(row.beatId))
  const producers = scored.producers.filter(row => [p1.id, p2.id].includes(row.producerId))

  assert.deepEqual(
    beats.map(row => ({ beatId: row.beatId, score: row.score, listeners: row.listeners })),
    [
      { beatId: beat2.id, score: 6, listeners: 3 },
      { beatId: beat1.id, score: 6, listeners: 2 },
    ],
  )
  assert.deepEqual(
    beats.find(row => row.beatId === beat1.id)?.breakdown,
    { streams: 2, likes: 0, comments: 0, shares: 0, saves: 0, purchases: 2 },
  )
  assert.deepEqual(
    beats.find(row => row.beatId === beat2.id)?.breakdown,
    { streams: 1, likes: 1, comments: 0, shares: 0, saves: 0, purchases: 1 },
  )

  // Both producers total 6 and total listeners 4. Ordering uses event
  // listeners (P2=3 > P1=2) before createdAt, even though P1 was created first.
  assert.deepEqual(
    producers.map(row => ({ producerId: row.producerId, score: row.score, listeners: row.listeners })),
    [
      { producerId: p2.id, score: 6, listeners: 4 },
      { producerId: p1.id, score: 6, listeners: 4 },
    ],
  )
})

test('two refreshes started together leave one complete board', async () => {
  const [a] = await Promise.all([
    refreshLiveLeaderboard(now, { excludeDev: false }),
    refreshLiveLeaderboard(now, { excludeDev: false }),
  ])
  const weekStart = weekStartFor(now)
  const rows = await prisma.liveLeaderboardEntry.findMany({ where: { weekStart } })
  const beats = rows.filter(row => row.kind === 'BEAT')
  const producers = rows.filter(row => row.kind === 'PRODUCER')
  assert.equal(beats.length, a.beats)
  assert.equal(producers.length, a.producers)
  const beatRanks = beats.map(row => row.rank).sort((x, y) => x - y)
  assert.deepEqual(beatRanks, Array.from({ length: a.beats }, (_, i) => i + 1))
})
