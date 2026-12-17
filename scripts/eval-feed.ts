/**
 * Paired feed evaluation harness. Usage:
 *   node --env-file=.env scripts/eval-feed.ts --label paired-baseline \
 *     --beats 500 --producers 20 --artists 100 --seeds 42,43,44 \
 *     --rng-seeds 1001,1002,1003,1004,1005,1006 --out <json>
 *
 * Per seed: clean + seed once, eval setup once, then run all 4 variants
 * (baseline, change1, change2, both) against the SAME dataset with the SAME
 * RNG seeds, alternating variant order per RNG seed, after a warm-up pass.
 */
import { writeFile } from 'node:fs/promises'
import { prisma } from '../lib/prisma.ts'
import { purgeDevDataset, seedDevDataset, mulberry32 } from '../lib/dev-seed.ts'
import { getFeedPage, type EvalVariant } from '../lib/recommendations/feed.ts'
import { EVENT_WEIGHTS, type EventTypeName } from '../lib/recommendations/constants.ts'
import { rebuildBeatVector, rebuildUserVector } from '../lib/recommendations/vectors.ts'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_GENRES = ['trap', 'drill', 'house', 'lofi', 'ambient', 'jazz']
const POSITIVE_TYPES = (Object.keys(EVENT_WEIGHTS) as EventTypeName[]).filter(
  t => (EVENT_WEIGHTS[t] ?? 0) > 0,
)
const HOLD_OUT_EVENTS = 5
const VARIANTS: EvalVariant[] = ['baseline', 'change1', 'change2', 'both']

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

const label = argValue('--label') ?? 'paired'
const seeds = (argValue('--seeds') ?? '42,43,44')
  .split(',')
  .map(s => Number.parseInt(s.trim(), 10))
  .filter(Number.isFinite)
const rngSeeds = (argValue('--rng-seeds') ?? '1001,1002,1003,1004,1005,1006')
  .split(',')
  .map(s => Number.parseInt(s.trim(), 10))
  .filter(Number.isFinite)
const beatsCount = argNumber('--beats', 500)
const producersCount = argNumber('--producers', 20)
const artistsCount = argNumber('--artists', 100)
const eventsPerUser = argNumber('--events', 40)
const outPath = argValue('--out')

type VariantMetrics = {
  variant: EvalVariant
  recallAt10: number
  recallHits: number
  recallTargets: number
  maxBeatsPerProducerPage1: number
  distinctProducersShown: number
  newProducerShare: number
  p95GetFeedPageMs: number
}

type DatasetResult = {
  seed: number
  variants: Record<EvalVariant, VariantMetrics>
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
  const windowMs = 14 * DAY_MS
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
        createdAt: new Date(now - rand() * windowMs),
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
  const artistIds = artists.map(a => a.id)
  const events = await prisma.engagementEvent.findMany({
    where: { userId: { in: artistIds }, type: { in: POSITIVE_TYPES } },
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

async function runSeed(seed: number): Promise<DatasetResult> {
  console.log(`\n=== seed ${seed}: clean + seed once ===`)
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

  // warm-up pass per variant (discarded) so p95 is fair
  for (const variant of VARIANTS) {
    for (const artist of artists) {
      await getFeedPage(artist.id, { seed: 999, evalVariant: variant })
    }
  }

  const acc = new Map<EvalVariant, {
    hits: number
    targets: number
    maxPerProducer: number
    producers: Set<string>
    newBeats: number
    pageBeats: number
    times: number[]
  }>()
  for (const variant of VARIANTS) {
    acc.set(variant, {
      hits: 0,
      targets: 0,
      maxPerProducer: 0,
      producers: new Set<string>(),
      newBeats: 0,
      pageBeats: 0,
      times: [],
    })
  }

  for (let r = 0; r < rngSeeds.length; r++) {
    const rngSeed = rngSeeds[r]!
    const order = r % 2 === 0 ? VARIANTS : [...VARIANTS].reverse()
    for (const variant of order) {
      const a = acc.get(variant)!
      for (const artist of artists) {
        const started = performance.now()
        const page = await getFeedPage(artist.id, { seed: rngSeed, evalVariant: variant })
        a.times.push(performance.now() - started)

        const shownIds = new Set(page.beats.map(b => b.id))
        const userTargets = targets.get(artist.id)
        if (userTargets) {
          for (const id of userTargets) {
            a.targets += 1
            if (shownIds.has(id)) a.hits += 1
          }
        }
        const perProducer = new Map<string, number>()
        for (const beat of page.beats) {
          perProducer.set(beat.producerId, (perProducer.get(beat.producerId) ?? 0) + 1)
          a.producers.add(beat.producerId)
          a.pageBeats += 1
          if ((prodCounts.get(beat.producerId) ?? 0) < 10) a.newBeats += 1
        }
        for (const count of perProducer.values()) {
          if (count > a.maxPerProducer) a.maxPerProducer = count
        }
      }
    }
  }

  const variants = {} as Record<EvalVariant, VariantMetrics>
  for (const variant of VARIANTS) {
    const a = acc.get(variant)!
    variants[variant] = {
      variant,
      recallAt10: a.targets > 0 ? a.hits / a.targets : 0,
      recallHits: a.hits,
      recallTargets: a.targets,
      maxBeatsPerProducerPage1: a.maxPerProducer,
      distinctProducersShown: a.producers.size,
      newProducerShare: a.pageBeats > 0 ? a.newBeats / a.pageBeats : 0,
      p95GetFeedPageMs: p95(a.times),
    }
  }
  return { seed, variants }
}

function fmt(n: number, digits = 3): string {
  return n.toFixed(digits)
}

async function main() {
  const datasets: DatasetResult[] = []
  for (const seed of seeds) datasets.push(await runSeed(seed))

  const avg = (variant: EvalVariant, get: (m: VariantMetrics) => number) =>
    datasets.reduce((s, d) => s + get(d.variants[variant]), 0) / datasets.length

  console.log(`\n### ${label} — averages over datasets (paired, ${rngSeeds.length} RNG seeds each)`)
  console.log(`| Metric | baseline | change1 | change2 | both |`)
  console.log(`|---|---|---|---|---|`)
  const rowAbs = (name: string, get: (m: VariantMetrics) => string) =>
    console.log(`| ${name} | ${VARIANTS.map(v => get({
      variant: v,
      recallAt10: avg(v, m => m.recallAt10),
      recallHits: 0,
      recallTargets: 0,
      maxBeatsPerProducerPage1: avg(v, m => m.maxBeatsPerProducerPage1),
      distinctProducersShown: avg(v, m => m.distinctProducersShown),
      newProducerShare: avg(v, m => m.newProducerShare),
      p95GetFeedPageMs: avg(v, m => m.p95GetFeedPageMs),
    })).join(' | ')} |`)
  rowAbs('Recall@10', m => fmt(m.recallAt10, 4))
  rowAbs('Max beats per producer on page 1', m => fmt(m.maxBeatsPerProducerPage1, 2))
  rowAbs('Distinct producers shown', m => fmt(m.distinctProducersShown, 1))
  rowAbs('Share page 1 from <10-event producers', m => fmt(m.newProducerShare, 4))
  rowAbs('p95 getFeedPage ms', m => fmt(m.p95GetFeedPageMs, 2))

  console.log(`\n### ${label} — per-dataset difference from baseline (Δ)`)
  console.log(`| Dataset | Variant | Δ Recall@10 rel | Δ Max/prod | Δ Distinct | Δ <10-event share | Δ p95 rel |`)
  console.log(`|---|---|---|---|---|---|---|`)
  for (const d of datasets) {
    const base = d.variants.baseline
    for (const variant of VARIANTS) {
      if (variant === 'baseline') continue
      const v = d.variants[variant]
      const recallRel = base.recallAt10 > 0 ? (v.recallAt10 / base.recallAt10 - 1) * 100 : 0
      const p95Rel = base.p95GetFeedPageMs > 0 ? (v.p95GetFeedPageMs / base.p95GetFeedPageMs - 1) * 100 : 0
      console.log(
        `| ${d.seed} | ${variant} | ${recallRel >= 0 ? '+' : ''}${recallRel.toFixed(2)}% | ` +
          `${v.maxBeatsPerProducerPage1 - base.maxBeatsPerProducerPage1 >= 0 ? '+' : ''}${(v.maxBeatsPerProducerPage1 - base.maxBeatsPerProducerPage1).toFixed(2)} | ` +
          `${v.distinctProducersShown - base.distinctProducersShown >= 0 ? '+' : ''}${(v.distinctProducersShown - base.distinctProducersShown).toFixed(1)} | ` +
          `${v.newProducerShare - base.newProducerShare >= 0 ? '+' : ''}${(v.newProducerShare - base.newProducerShare).toFixed(4)} | ` +
          `${p95Rel >= 0 ? '+' : ''}${p95Rel.toFixed(2)}% |`,
      )
    }
  }

  // average deltas for both vs baseline
  const baseAvg = {
    recall: avg('baseline', m => m.recallAt10),
    max: avg('baseline', m => m.maxBeatsPerProducerPage1),
    distinct: avg('baseline', m => m.distinctProducersShown),
    share: avg('baseline', m => m.newProducerShare),
    p95: avg('baseline', m => m.p95GetFeedPageMs),
  }
  const avgDeltas: Record<string, { recallRelPct: number; shareDelta: number; p95RelPct: number }> = {}
  for (const variant of VARIANTS) {
    const v = {
      recall: avg(variant, m => m.recallAt10),
      share: avg(variant, m => m.newProducerShare),
      p95: avg(variant, m => m.p95GetFeedPageMs),
    }
    avgDeltas[variant] = {
      recallRelPct: baseAvg.recall > 0 ? (v.recall / baseAvg.recall - 1) * 100 : 0,
      shareDelta: v.share - baseAvg.share,
      p95RelPct: baseAvg.p95 > 0 ? (v.p95 / baseAvg.p95 - 1) * 100 : 0,
    }
  }
  console.log(`\n### ${label} — average Δ vs baseline`)
  console.log(`| Variant | Δ Recall rel | Δ <10-event share | Δ p95 rel |`)
  console.log(`|---|---|---|---|`)
  for (const variant of VARIANTS) {
    const d = avgDeltas[variant]!
    console.log(
      `| ${variant} | ${d.recallRelPct >= 0 ? '+' : ''}${d.recallRelPct.toFixed(2)}% | ` +
        `${d.shareDelta >= 0 ? '+' : ''}${d.shareDelta.toFixed(4)} | ${d.p95RelPct >= 0 ? '+' : ''}${d.p95RelPct.toFixed(2)}% |`,
    )
  }

  const payload = { label, seeds, rngSeeds, beats: beatsCount, producers: producersCount, artists: artistsCount, holdOutEvents: HOLD_OUT_EVENTS, datasets, avgDeltas }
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
