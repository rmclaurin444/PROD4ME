/**
 * Feed ranking evaluation harness (baseline ranking path).
 *
 *   node --env-file=.env scripts/eval-feed.ts --label baseline \
 *     --beats 500 --producers 20 --artists 100 --seeds 42,43,44 \
 *     --rng-seed 1001 --out <json>
 *
 * Each seed: clean dev dataset, reseed, eval-only setup (seeded STREAM
 * impressions, 5 new zero-event producers x 3 beats, Follow rows from
 * FOLLOW_PRODUCER events, hold out each artist's 5 most recent positive
 * events), rank page 1 and report metrics.
 */
import { writeFile } from 'node:fs/promises'
import { prisma } from '../lib/prisma.ts'
import { purgeDevDataset, seedDevDataset, mulberry32 } from '../lib/dev-seed.ts'
import { getFeedPage } from '../lib/recommendations/feed.ts'
import { EVENT_WEIGHTS, type EventTypeName } from '../lib/recommendations/constants.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_GENRES = ['trap', 'drill', 'house', 'lofi', 'ambient', 'jazz']
const POSITIVE_TYPES = (Object.keys(EVENT_WEIGHTS) as EventTypeName[]).filter(
  t => (EVENT_WEIGHTS[t] ?? 0) > 0,
)
const HOLD_OUT_EVENTS = 5

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}
function argNumber(name: string, fallback: number): number {
  const raw = argValue(name)
  if (raw === undefined) return fallback
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : fallback
}

const label = argValue('--label') ?? 'run'
const seeds = (argValue('--seeds') ?? '42,43,44')
  .split(',')
  .map(s => Number.parseInt(s.trim(), 10))
  .filter(Number.isFinite)
const rngSeed = argNumber('--rng-seed', 1001)
const beatsCount = argNumber('--beats', 500)
const producersCount = argNumber('--producers', 20)
const artistsCount = argNumber('--artists', 100)
const eventsPerUser = argNumber('--events', 40)
const outPath = argValue('--out')

type SeedMetrics = {
  seed: number
  recallAt10: number
  recallHits: number
  recallTargets: number
  maxBeatsPerProducerPage1: number
  distinctProducersShown: number
  newProducerShare: number
  p95GetFeedPageMs: number
  users: number
  pageBeats: number
}

async function addSeededStreams(seed: number): Promise<{ beatsAbove50: number; beatsBelow50: number }> {
  const rand = mulberry32(seed ^ 0x9e3779b9)
  const artists = await prisma.user.findMany({
    where: { email: { startsWith: 'dev-artist-' }, role: 'ARTIST' },
    select: { id: true },
    orderBy: { email: 'asc' },
  })
  const producers = await prisma.user.findMany({
    where: { email: { startsWith: 'dev-producer-' }, role: 'PRODUCER' },
    select: { id: true },
  })
  const beatRows = await prisma.beat.findMany({
    where: { producerId: { in: producers.map(p => p.id) } },
    select: { id: true },
    orderBy: { id: 'asc' },
  })
  if (artists.length === 0 || beatRows.length === 0) return { beatsAbove50: 0, beatsBelow50: 0 }
  const rows: Array<{ userId: string; beatId: string; type: 'STREAM'; createdAt: Date }> = []
  const now = Date.now()
  let beatsAbove50 = 0
  let beatsBelow50 = 0
  for (const beat of beatRows) {
    const roll = rand()
    let streams = 0
    if (roll < 0.3) {
      streams = 55 + Math.floor(rand() * 20)
      beatsAbove50 += 1
    } else if (roll < 0.45) {
      streams = 5 + Math.floor(rand() * 15)
    } else {
      beatsBelow50 += 1
    }
    for (let i = 0; i < streams; i++) {
      rows.push({
        userId: artists[Math.floor(rand() * artists.length)]!.id,
        beatId: beat.id,
        type: 'STREAM',
        createdAt: new Date(now - rand() * 14 * DAY_MS),
      })
    }
  }
  for (let i = 0; i < rows.length; i += 5000) {
    await prisma.engagementEvent.createMany({ data: rows.slice(i, i + 5000) })
  }
  return { beatsAbove50, beatsBelow50 }
}

async function addNewProducers(seed: number): Promise<number> {
  const tags = await prisma.tag.findMany({
    where: { slug: { in: DEFAULT_GENRES } },
    select: { id: true },
    orderBy: { slug: 'asc' },
  })
  let created = 0
  for (let i = 0; i < 5; i++) {
    const producer = await prisma.user.create({
      data: {
        email: `dev-eval-newprod-${seed}-${i}@prod4me.dev`,
        name: `Eval New Producer ${seed}-${i}`,
        username: `dev_eval_newprod_${seed}_${i}`,
        password: 'x',
        role: 'PRODUCER',
        bio: 'Eval new producer fixture.',
      },
    })
    for (let j = 0; j < 3; j++) {
      const tag = tags[(i * 3 + j) % tags.length]
      const beat = await prisma.beat.create({
        data: {
          title: `Eval New Beat ${seed}-${i}-${j}`,
          audioKey: `eval/none-${seed}-${i}-${j}.mp3`,
          price: 19,
          producerId: producer.id,
          ...(tag ? { tags: { connect: [{ id: tag.id }] } } : {}),
        },
      })
      await rebuildBeatVector(beat.id)
      created += 1
    }
  }
  return created
}

async function addFollowRows(): Promise<number> {
  const events = await prisma.engagementEvent.findMany({
    where: { type: 'FOLLOW_PRODUCER' },
    select: { userId: true, beat: { select: { producerId: true } } },
  })
  const seen = new Set<string>()
  const data: Array<{ followerId: string; followingId: string }> = []
  for (const event of events) {
    const key = `${event.userId}|${event.beat.producerId}`
    if (seen.has(key)) continue
    seen.add(key)
    data.push({ followerId: event.userId, followingId: event.beat.producerId })
  }
  if (data.length > 0) await prisma.follow.createMany({ data, skipDuplicates: true })
  return data.length
}

async function holdOutRecentPositive(): Promise<Map<string, Set<string>>> {
  const artists = await prisma.user.findMany({
    where: { email: { startsWith: 'dev-artist-' }, role: 'ARTIST' },
    select: { id: true },
    orderBy: { email: 'asc' },
  })
  const events = await prisma.engagementEvent.findMany({
    where: { userId: { in: artists.map(a => a.id) }, type: { in: POSITIVE_TYPES } },
    select: { id: true, userId: true, beatId: true, type: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  const byUser = new Map<string, typeof events>()
  for (const event of events) {
    const list = byUser.get(event.userId) ?? []
    if (list.length < HOLD_OUT_EVENTS) {
      list.push(event)
      byUser.set(event.userId, list)
    }
  }
  const targets = new Map<string, Set<string>>()
  const outside = new Date(Date.now() - 100 * DAY_MS)
  for (const artist of artists) {
    const heldOut = byUser.get(artist.id) ?? []
    const heldBeatIds = Array.from(new Set(heldOut.map(e => e.beatId)))
    if (heldBeatIds.length === 0) continue
    await prisma.engagementEvent.updateMany({
      where: { userId: artist.id, beatId: { in: heldBeatIds } },
      data: { createdAt: outside },
    })
    await rebuildUserVector(artist.id)
    const liked = new Set(heldOut.map(e => e.beatId))
    if (liked.size > 0) targets.set(artist.id, liked)
  }
  return targets
}

async function producerEventCounts(): Promise<Map<string, number>> {
  const rows = await prisma.$queryRaw<Array<{ producerId: string; n: bigint | number }>>`
    SELECT b."producerId" AS "producerId", COUNT(*) AS n
    FROM "EngagementEvent" e
    JOIN "Beat" b ON b.id = e."beatId"
    GROUP BY b."producerId"`
  const map = new Map<string, number>()
  for (const row of rows) map.set(row.producerId, Number(row.n))
  return map
}

function p95(times: number[]): number {
  if (times.length === 0) return 0
  const sorted = [...times].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)
  return sorted[index]!
}

async function runSeed(seed: number): Promise<SeedMetrics> {
  console.log(`\n=== seed ${seed}: clean + reseed ===`)
  await purgeDevDataset()
  await seedDevDataset({
    beats: beatsCount,
    producers: producersCount,
    artists: artistsCount,
    genres: DEFAULT_GENRES,
    eventsPerUser,
    seed,
    log: () => {},
  })
  const streamStats = await addSeededStreams(seed)
  const newBeats = await addNewProducers(seed)
  const followRows = await addFollowRows()
  const targets = await holdOutRecentPositive()
  console.log(
    `seed ${seed}: streams above50=${streamStats.beatsAbove50} below50=${streamStats.beatsBelow50}; ` +
      `new beats=${newBeats}; follow rows=${followRows}; recall users=${targets.size}`,
  )

  const artists = await prisma.user.findMany({
    where: { email: { startsWith: 'dev-artist-' }, role: 'ARTIST' },
    select: { id: true },
    orderBy: { email: 'asc' },
  })
  const prodCounts = await producerEventCounts()
  let hits = 0
  let totalTargets = 0
  let maxPerProducer = 0
  let newProducerBeats = 0
  let totalPageBeats = 0
  const shownProducers = new Set<string>()
  const times: number[] = []

  for (const artist of artists) {
    const started = performance.now()
    const page = await getFeedPage(artist.id, { seed: rngSeed })
    times.push(performance.now() - started)

    const shownIds = new Set(page.beats.map(b => b.id))
    const userTargets = targets.get(artist.id)
    if (userTargets) {
      for (const id of userTargets) {
        totalTargets += 1
        if (shownIds.has(id)) hits += 1
      }
    }
    const perProducer = new Map<string, number>()
    for (const beat of page.beats) {
      perProducer.set(beat.producerId, (perProducer.get(beat.producerId) ?? 0) + 1)
      shownProducers.add(beat.producerId)
      totalPageBeats += 1
      if ((prodCounts.get(beat.producerId) ?? 0) < 10) newProducerBeats += 1
    }
    for (const count of perProducer.values()) {
      if (count > maxPerProducer) maxPerProducer = count
    }
  }

  return {
    seed,
    recallAt10: totalTargets > 0 ? hits / totalTargets : 0,
    recallHits: hits,
    recallTargets: totalTargets,
    maxBeatsPerProducerPage1: maxPerProducer,
    distinctProducersShown: shownProducers.size,
    newProducerShare: totalPageBeats > 0 ? newProducerBeats / totalPageBeats : 0,
    p95GetFeedPageMs: p95(times),
    users: artists.length,
    pageBeats: totalPageBeats,
  }
}

async function main() {
  const results: SeedMetrics[] = []
  for (const seed of seeds) results.push(await runSeed(seed))
  const avg = (get: (r: SeedMetrics) => number) =>
    results.reduce((s, r) => s + get(r), 0) / results.length

  console.log(`\n### ${label}`)
  console.log(`| Metric | ${seeds.join(' | ')} | Average |`)
  console.log(`|---|${seeds.map(() => '---').join('|')}|---|`)
  const row = (name: string, get: (r: SeedMetrics) => string, avgValue: string) =>
    console.log(`| ${name} | ${results.map(r => get(r)).join(' | ')} | ${avgValue} |`)
  row('Recall@10', r => r.recallAt10.toFixed(3), avg(r => r.recallAt10).toFixed(3))
  row('Max beats per producer on page 1', r => String(r.maxBeatsPerProducerPage1), avg(r => r.maxBeatsPerProducerPage1).toFixed(2))
  row('Distinct producers shown', r => String(r.distinctProducersShown), avg(r => r.distinctProducersShown).toFixed(1))
  row('Share page 1 from <10-event producers', r => r.newProducerShare.toFixed(4), avg(r => r.newProducerShare).toFixed(4))
  row('p95 getFeedPage ms', r => r.p95GetFeedPageMs.toFixed(2), avg(r => r.p95GetFeedPageMs).toFixed(2))

  const payload = { label, seeds, rngSeed, beats: beatsCount, producers: producersCount, artists: artistsCount, holdOutEvents: HOLD_OUT_EVENTS, results }
  if (outPath) await writeFile(outPath, JSON.stringify(payload, null, 2))
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
