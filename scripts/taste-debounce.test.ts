/**
 * Round-2 fix 1: taste rebuild debounce with a real pg-boss worker.
 * Run against a disposable migrated database:
 *   DATABASE_URL=<url> node --env-file=.env --test scripts/taste-debounce.test.ts
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from '../lib/prisma.ts'
import {
  createBoss,
  ensureQueues,
  enqueueTasteRebuild,
  QUEUE_NAMES,
  stopProducerBoss,
} from '../lib/jobs/queue.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const emailPrefix = `taste-debounce-${stamp}`
const uid = (suffix: string) => `td_${suffix}_${stamp}`.slice(0, 28)

async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: emailPrefix } } }).catch(() => {})
  await prisma.tag.deleteMany({ where: { slug: { startsWith: `td-${stamp}` } } }).catch(() => {})
}

await cleanup()

const producer = await prisma.user.create({
  data: {
    email: `${emailPrefix}-producer@test.dev`,
    username: uid('prod'),
    name: 'Taste Producer',
    role: 'PRODUCER',
  },
})
const viewer = await prisma.user.create({
  data: {
    email: `${emailPrefix}-viewer@test.dev`,
    username: uid('view'),
    name: 'Taste Viewer',
    role: 'ARTIST',
  },
})
const tagA = await prisma.tag.create({
  data: { name: `td-a-${stamp}`, slug: `td-${stamp}-a` },
})
const tagB = await prisma.tag.create({
  data: { name: `td-b-${stamp}`, slug: `td-${stamp}-b` },
})
async function makeBeat(tagId: string, title: string) {
  const beat = await prisma.beat.create({
    data: {
      title,
      audioKey: 'td/none.mp3',
      price: 0,
      producerId: producer.id,
      tags: { connect: [{ id: tagId }] },
    },
  })
  await rebuildBeatVector(beat.id)
  return beat
}
const beatA = await makeBeat(tagA.id, 'Taste A')
const beatB = await makeBeat(tagB.id, 'Taste B')

const workerBoss = createBoss('worker')
await workerBoss.start()
await ensureQueues(workerBoss)
await workerBoss.work<{ userId: string }>(QUEUE_NAMES.tasteRebuild, async jobs => {
  for (const job of jobs) await rebuildUserVector(job.data.userId)
})

async function tasteVector(userId: string): Promise<number[] | null> {
  const rows = await prisma.$queryRaw<Array<{ v: string | null }>>`
    SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${userId}`
  const text = rows[0]?.v
  if (!text) return null
  return text.replace('[', '').replace(']', '').split(',').map(Number)
}

async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return true
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

after(async () => {
  await workerBoss.stop({ graceful: true, timeout: 10_000 }).catch(() => {})
  await stopProducerBoss().catch(() => {})
  await cleanup()
  await prisma.$disconnect()
})

test('second event in the same window is rebuilt in the next window', async () => {
  await prisma.engagementEvent.create({
    data: { userId: viewer.id, beatId: beatA.id, type: 'LIKE' },
  })
  await enqueueTasteRebuild(viewer.id)
  const first = await waitFor(async () => (await tasteVector(viewer.id)) !== null, 10_000)
  assert.ok(first, 'first rebuild runs')

  // Same 30-second window (as long as the first job just ran); the second
  // send is deferred to the next window, not dropped.
  await prisma.engagementEvent.create({
    data: { userId: viewer.id, beatId: beatB.id, type: 'LIKE' },
  })
  await enqueueTasteRebuild(viewer.id)
  const includesSecond = await waitFor(async () => {
    const vec = await tasteVector(viewer.id)
    return Boolean(vec && (vec[tagB.vectorIndex!] ?? 0) > 0)
  }, 65_000)
  assert.ok(includesSecond, 'taste vector includes the second event within 60s')
})

test('many sends in one window create at most two taste-rebuild jobs', async () => {
  const other = await prisma.user.create({
    data: {
      email: `${emailPrefix}-many@test.dev`,
      username: uid('many'),
      name: 'Many Sends',
      role: 'ARTIST',
    },
  })
  // Start immediately after a slot boundary so every send lands in one window.
  const waitMs = 30_000 - (Date.now() % 30_000) + 50
  if (waitMs < 29_500) await new Promise(resolve => setTimeout(resolve, waitMs))
  const before = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM pgboss.job WHERE name = 'taste-rebuild' AND data->>'userId' = ${other.id}`
  for (let i = 0; i < 20; i++) await enqueueTasteRebuild(other.id)
  const afterRows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM pgboss.job WHERE name = 'taste-rebuild' AND data->>'userId' = ${other.id}`
  assert.equal(before.length, 0)
  assert.ok(afterRows.length >= 1, 'at least the first job exists')
  assert.ok(afterRows.length <= 2, `at most two jobs in one window (got ${afterRows.length})`)
})
