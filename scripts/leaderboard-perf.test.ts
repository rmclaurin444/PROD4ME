/**
 * Round-2 fix 3: leaderboard refresh performance and atomicity.
 *
 * Run against a disposable migrated database with:
 *   RUN_LEADERBOARD_PERF=1 DATABASE_URL=<url> node --env-file=.env --test scripts/leaderboard-perf.test.ts
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import { refreshLiveLeaderboard } from '../lib/leaderboard/live.ts'

const enabled = process.env.RUN_LEADERBOARD_PERF === '1'
const stamp = Date.now().toString(36)
const producerPrefix = `lp${stamp}`
const artistPrefix = `la${stamp}`
const beatPrefix = `lb${stamp}`

async function cleanup() {
  await prisma.$executeRawUnsafe(
    `DELETE FROM "User" WHERE email LIKE '%@perf.test'`,
  )
  await prisma.liveLeaderboardEntry.deleteMany({})
}

async function seed() {
  await prisma.$executeRawUnsafe(`ALTER TABLE "Beat" DISABLE TRIGGER beat_stats_after_insert`)
  try {
    await prisma.$executeRawUnsafe(`
      INSERT INTO "User" (id, email, name, role, username, "createdAt", "updatedAt")
      SELECT '${producerPrefix}' || g,
             '${producerPrefix}' || g || '@perf.test',
             'Perf Producer ' || g,
             'PRODUCER',
             '${producerPrefix}' || g,
             now() - interval '30 days',
             now()
      FROM generate_series(1, 4000) g
    `)
    await prisma.$executeRawUnsafe(`
      INSERT INTO "User" (id, email, name, role, username, "createdAt", "updatedAt")
      SELECT '${artistPrefix}' || g,
             '${artistPrefix}' || g || '@perf.test',
             'Perf Artist ' || g,
             'ARTIST',
             '${artistPrefix}' || g,
             now() - interval '30 days',
             now()
      FROM generate_series(1, 4000) g
    `)
    await prisma.$executeRawUnsafe(`
      INSERT INTO "Beat" (id, title, "audioKey", "producerId", "createdAt", "updatedAt")
      SELECT '${beatPrefix}' || g,
             'Perf Beat ' || g,
             'perf/' || g || '.mp3',
             '${producerPrefix}' || (((g - 1) % 4000) + 1),
             now() - ((g % 90) || ' days')::interval,
             now()
      FROM generate_series(1, 40000) g
    `)
    await prisma.$executeRawUnsafe(`
      INSERT INTO "EngagementEvent" (id, "userId", "beatId", type, "createdAt")
      SELECT 'le${stamp}' || g,
             '${artistPrefix}' || (((g - 1) % 4000) + 1),
             '${beatPrefix}' || (((g * 7) % 40000) + 1),
             CASE g % 15
               WHEN 0 THEN 'STREAM'::"EngagementEventType"
               WHEN 1 THEN 'PLAY_50'::"EngagementEventType"
               WHEN 2 THEN 'PLAY_COMPLETE'::"EngagementEventType"
               WHEN 3 THEN 'LISTEN'::"EngagementEventType"
               WHEN 4 THEN 'REPLAY'::"EngagementEventType"
               WHEN 5 THEN 'TAG_TAP'::"EngagementEventType"
               WHEN 6 THEN 'LIKE'::"EngagementEventType"
               WHEN 7 THEN 'SAVE'::"EngagementEventType"
               WHEN 8 THEN 'FOLLOW_PRODUCER'::"EngagementEventType"
               WHEN 9 THEN 'OFFER'::"EngagementEventType"
               WHEN 10 THEN 'BUY'::"EngagementEventType"
               WHEN 11 THEN 'COMMENT'::"EngagementEventType"
               WHEN 12 THEN 'SKIP'::"EngagementEventType"
               WHEN 13 THEN 'SHARE'::"EngagementEventType"
               ELSE 'NOT_INTERESTED'::"EngagementEventType"
             END,
             now() - ((g % 90) * interval '1 day') - ((g % 86400) * interval '1 second')
      FROM generate_series(1, 2000000) g
    `)
  } finally {
    await prisma.$executeRawUnsafe(`ALTER TABLE "Beat" ENABLE TRIGGER beat_stats_after_insert`)
  }
}

after(async () => {
  if (enabled) await cleanup().catch(() => {})
  await prisma.$disconnect()
})

test('refresh takes under 10 seconds with 4,000 producers and 2M events', { skip: !enabled }, async () => {
  await cleanup()
  await seed()
  const started = performance.now()
  const result = await refreshLiveLeaderboard(new Date(), { excludeDev: false })
  const elapsed = performance.now() - started
  console.log(`refreshLiveLeaderboard: ${elapsed.toFixed(0)}ms`, result)
  assert.ok(result.producers > 0, 'generated a producer board')
  assert.ok(elapsed < 10_000, `refresh took ${elapsed.toFixed(0)}ms, expected < 10s`)
})

test('two refreshes started together leave one complete board', { skip: !enabled }, async () => {
  const board = await refreshLiveLeaderboard(new Date(), { excludeDev: false })
  const weekStart = board.weekStart
  const [a, b] = await Promise.all([
    refreshLiveLeaderboard(new Date(), { excludeDev: false }),
    refreshLiveLeaderboard(new Date(), { excludeDev: false }),
  ])
  const rows = await prisma.liveLeaderboardEntry.findMany({
    where: { weekStart },
    select: { kind: true, rank: true, beatId: true, producerId: true },
  })
  const beatRows = rows.filter(row => row.kind === 'BEAT')
  const producerRows = rows.filter(row => row.kind === 'PRODUCER')
  assert.equal(a.weekStart.getTime(), weekStart.getTime())
  assert.equal(b.weekStart.getTime(), weekStart.getTime())
  assert.equal(beatRows.length, a.beats, 'one complete beat board remains')
  assert.equal(producerRows.length, a.producers, 'one complete producer board remains')
  const ranks = new Set(beatRows.map(row => row.rank))
  assert.equal(ranks.size, beatRows.length, 'no duplicate ranks')
  for (let i = 1; i <= beatRows.length; i++) {
    assert.ok(ranks.has(i), `missing rank ${i}`)
  }
})
