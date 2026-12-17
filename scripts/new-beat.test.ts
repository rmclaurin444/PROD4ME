import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRng, sampleBeta, weightedSample } from '../lib/recommendations/random.ts'
import {
  newBeatBetaParams,
  pickNewBeat,
  type NewBeatCandidate,
} from '../lib/recommendations/newBeat.ts'
import {
  NEW_BEAT_ALPHA_PRIOR,
  NEW_BEAT_BETA_PRIOR,
  NEW_BEAT_IMPRESSION_LIMIT,
} from '../lib/recommendations/constants.ts'

test('seeded rng and beta sampler deterministic', () => {
  const a = createRng(123)
  const b = createRng(123)
  for (let i = 0; i < 10; i++) assert.equal(a(), b())
  const drawsA = Array.from({ length: 5 }, () => sampleBeta(createRng(7), 1, 9))
  const drawsB = Array.from({ length: 5 }, () => sampleBeta(createRng(7), 1, 9))
  assert.deepEqual(drawsA, drawsB)
  assert.ok(drawsA.every(x => x > 0 && x < 1))
})

test('beta prior draws approximate expected means', () => {
  const rng = createRng(42)
  const n = 4000
  let sum1 = 0
  let sum2 = 0
  for (let i = 0; i < n; i++) {
    sum1 += sampleBeta(rng, 1, 9)
    sum2 += sampleBeta(rng, 11, 9)
  }
  assert.ok(Math.abs(sum1 / n - 1 / 10) < 0.02, `Beta(1,9) mean ~0.1 (got ${sum1 / n})`)
  assert.ok(Math.abs(sum2 / n - 11 / 20) < 0.02, `Beta(11,9) mean ~0.55 (got ${sum2 / n})`)
})

test('beta params: p distinct positive users capped at n impressions', () => {
  assert.deepEqual(newBeatBetaParams(10, 3), {
    alpha: NEW_BEAT_ALPHA_PRIOR + 3,
    beta: NEW_BEAT_BETA_PRIOR + 10 - 3,
  })
  // p > n (e.g. likes without impressions) caps p at n; n=0 => p=0
  assert.deepEqual(newBeatBetaParams(0, 7), {
    alpha: NEW_BEAT_ALPHA_PRIOR + 0,
    beta: NEW_BEAT_BETA_PRIOR + 0,
  })
  assert.deepEqual(newBeatBetaParams(2, 9), {
    alpha: NEW_BEAT_ALPHA_PRIOR + 2,
    beta: NEW_BEAT_BETA_PRIOR + 0,
  })
})

test('pickNewBeat picks highest beta draw among qualifying beats, seeded repeatable', () => {
  const candidates: NewBeatCandidate[] = [
    { beatId: 'a', impressions: 0, positiveUsers: 0 },
    { beatId: 'b', impressions: 5, positiveUsers: 4 },
    { beatId: 'c', impressions: NEW_BEAT_IMPRESSION_LIMIT, positiveUsers: 0 },
  ]
  // expected by replaying the same draw sequence with a fresh rng
  const rng = createRng(99)
  const draws = candidates.slice(0, 2).map(c => {
    const { alpha, beta } = newBeatBetaParams(c.impressions, c.positiveUsers)
    return { beatId: c.beatId, draw: sampleBeta(rng, alpha, beta) }
  })
  const expected = draws.reduce((best, cur) => (cur.draw > best.draw ? cur : best)).beatId
  const pickedA = pickNewBeat(candidates, createRng(99))
  const pickedB = pickNewBeat(candidates, createRng(99))
  assert.equal(pickedA?.beatId, expected)
  assert.deepEqual(pickedA, pickedB)
  assert.ok(pickedA?.beatId !== 'c', 'n == limit excluded')
})

test('pickNewBeat returns null when none under impression limit', () => {
  assert.equal(
    pickNewBeat([{ beatId: 'x', impressions: NEW_BEAT_IMPRESSION_LIMIT, positiveUsers: 0 }], createRng(1)),
    null,
  )
  assert.equal(
    pickNewBeat(
      [
        { beatId: 'x', impressions: NEW_BEAT_IMPRESSION_LIMIT + 5, positiveUsers: 1 },
        { beatId: 'y', impressions: 80, positiveUsers: 0 },
      ],
      createRng(1),
    ),
    null,
  )
})

test('weightedSample uses supplied rng deterministically', () => {
  const items = [
    { item: 'a', weight: 1 },
    { item: 'b', weight: 2 },
    { item: 'c', weight: 3 },
  ]
  const first = weightedSample(items, 2, createRng(5))
  const second = weightedSample(items, 2, createRng(5))
  assert.deepEqual(first, second)
  assert.equal(new Set(first).size, 2)
})
