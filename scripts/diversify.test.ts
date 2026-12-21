/**
 * Pure unit tests for the diversity re-rank. Run:
 *   node --env-file=.env --test scripts/diversify.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diversify, pickExploreWithProducerCap } from '../lib/recommendations/diversify.ts'
import type { DiversityCandidate } from '../lib/recommendations/diversify.ts'

function cand(
  beatId: string,
  producerId: string,
  tags: string[],
  score: number,
): DiversityCandidate {
  return { beatId, producerId, tags, score }
}

test('caps producer repetition when the pool can fill the page', () => {
  const spamProducer = Array.from({ length: 5 }, (_, i) =>
    cand(`a${i}`, 'P1', ['trap'], 1),
  )
  const alternatives = ['P2', 'P3', 'P4', 'P5'].flatMap(producer =>
    Array.from({ length: 2 }, (_, i) =>
      cand(`${producer}-${i}`, producer, ['jazz'], 0.5),
    ),
  )
  const out = diversify([...spamProducer, ...alternatives], 8, {
    producerEvents: { P1: 100, P2: 100, P3: 100, P4: 100, P5: 100 },
  })
  assert.equal(out.length, 8)
  assert.ok(
    out.filter(c => c.producerId === 'P1').length <= 2,
    'no producer exceeds cap when alternatives can fill the page',
  )
})

test('relaxes the producer cap when the pool cannot fill the page', () => {
  const onlyOneProducer = Array.from({ length: 5 }, (_, i) =>
    cand(`a${i}`, 'P1', ['trap'], 1),
  )
  const out = diversify(onlyOneProducer, 3, {})
  assert.equal(out.length, 3)
  assert.equal(out.filter(c => c.producerId === 'P1').length, 3)
})

test('MMR prefers a dissimilar tag set over a near-duplicate', () => {
  const first = cand('a1', 'P1', ['trap'], 1)
  const nearDuplicate = cand('a2', 'P2', ['trap'], 0.98)
  const dissimilar = cand('b', 'P3', ['jazz'], 0.9)
  const out = diversify([first, nearDuplicate, dissimilar], 3, {
    producerEvents: { P1: 100, P2: 100, P3: 100 },
  })
  assert.deepEqual(out.map(c => c.beatId), ['a1', 'b', 'a2'])
})

test('new-producer bonus shrinks as a beat gathers impressions', () => {
  const fresh = cand('fresh', 'NewP', ['trap'], 0.5)
  const impressed = cand('imp', 'NewP2', ['trap'], 0.5)
  const established = cand('est', 'OldP', ['trap'], 0.5)
  const out = diversify([fresh, impressed, established], 3, {
    beatImpressions: { fresh: 0, imp: 50, est: 0 },
    producerEvents: { NewP: 2, NewP2: 2, OldP: 50 },
  })
  assert.equal(out[0]!.beatId, 'fresh', 'unimpressed new producer gets full bonus')
  assert.equal(out[2]!.beatId, 'est', 'established producer gets no bonus')
})

test('explore picks respect producer counts from ranked slots', () => {
  const pool = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `p1-${i}`, producerId: 'P1' })),
    ...Array.from({ length: 3 }, (_, i) => ({ id: `p2-${i}`, producerId: 'P2' })),
    ...Array.from({ length: 2 }, (_, i) => ({ id: `p3-${i}`, producerId: 'P3' })),
  ]
  let n = 1
  const rng = () => ((n = (n * 16807) % 2147483647) / 2147483647)
  const result = pickExploreWithProducerCap(pool, 2, { P1: 2 }, 2, rng)
  assert.equal(result.picked.length, 2)
  assert.ok(
    result.picked.every(item => item.producerId !== 'P1'),
    'explore skips a producer already at the page cap while other producers are available',
  )
  assert.equal(result.producerCounts.P1, 2)
  assert.ok(result.picked.every(item => (result.producerCounts[item.producerId] ?? 0) <= 2))
})

test('explore relaxes producer cap only when remaining pool cannot fill it', () => {
  const pool = Array.from({ length: 5 }, (_, i) => ({ id: `p1-${i}`, producerId: 'P1' }))
  const result = pickExploreWithProducerCap(pool, 2, { P1: 2 }, 2)
  assert.equal(result.picked.length, 2)
  assert.equal(result.picked.filter(item => item.producerId === 'P1').length, 2)
  assert.equal(result.producerCounts.P1, 4)
})

test('deterministic across repeated calls', () => {
  const input = [
    cand('a', 'P1', ['trap'], 0.9),
    cand('b', 'P1', ['trap', 'drill'], 0.85),
    cand('c', 'P2', ['jazz'], 0.8),
    cand('d', 'P3', ['house'], 0.7),
  ]
  const first = diversify(input, 3, { producerEvents: { P1: 100, P2: 100, P3: 100 } })
  const second = diversify(input, 3, { producerEvents: { P1: 100, P2: 100, P3: 100 } })
  assert.deepEqual(first, second)
  assert.deepEqual(input.map(c => c.beatId), ['a', 'b', 'c', 'd'], 'input not mutated')
})
