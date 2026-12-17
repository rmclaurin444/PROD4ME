import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyProducerDecay } from '../lib/recommendations/producerDecay.ts'

type C = { beatId: string; producerId: string; score: number }

function c(beatId: string, producerId: string, score: number): C {
  return { beatId, producerId, score }
}

test('negative and zero scores clamp to zero', () => {
  const out = applyProducerDecay([c('a', 'P1', -0.4), c('b', 'P2', 0)])
  for (const item of out) assert.equal(item.adjustedScore, 0)
})

test('repeat producer beats decay by k: 1, 0.625, 0.4375 for decay .5 floor .25', () => {
  const out = applyProducerDecay([
    c('r1', 'PR', 0.8),
    c('r2', 'PR', 0.8),
    c('r3', 'PR', 0.8),
  ])
  assert.equal(out.length, 3)
  assert.ok(Math.abs(out[0]!.adjustedScore - 0.8) < 1e-9, 'k=0 factor 1')
  assert.ok(Math.abs(out[1]!.adjustedScore - 0.8 * 0.625) < 1e-9, 'k=1 factor 0.625')
  assert.ok(Math.abs(out[2]!.adjustedScore - 0.8 * 0.4375) < 1e-9, 'k=2 factor 0.4375')
})

test('decay re-sorts across producers; competitor beats demoted repeats', () => {
  const out = applyProducerDecay([
    c('p1', 'P1', 1.0),
    c('p1b', 'P1', 0.99),
    c('p2', 'P2', 0.9),
  ])
  assert.deepEqual(
    out.map(x => x.beatId),
    ['p1', 'p2', 'p1b'],
  )
})

test('session producer counts count as already shown higher beats', () => {
  const out = applyProducerDecay(
    [c('a', 'P1', 0.8), c('b', 'P1', 0.8), c('c', 'P2', 0.5)],
    { P1: 2 },
  )
  // P1 k starts at 2 -> factor 0.4375 -> 0.35; 0.8*0.4375 = .35 > .5? no .35 < .5
  // recompute: .8*.4375=.35; P2 stays .5 -> P2 first
  assert.equal(out[0]!.beatId, 'c')
  assert.ok(Math.abs(out[1]!.adjustedScore - 0.8 * 0.4375) < 1e-9)
  assert.ok(Math.abs(out[2]!.adjustedScore - 0.8 * 0.34375) < 1e-9)
})

test('decay never falls below floor and is deterministic', () => {
  const input = [c('a', 'P1', 1), c('b', 'P1', 1), c('c', 'P1', 1), c('d', 'P1', 1)]
  const a = applyProducerDecay(input)
  const b = applyProducerDecay(input)
  assert.deepEqual(a, b)
  assert.ok(Math.abs(a[3]!.adjustedScore - 0.34375) < 1e-9)
  const many = applyProducerDecay(Array.from({ length: 20 }, (_, i) => c(`x${i}`, 'P1', 1)))
  assert.ok(many[19]!.adjustedScore >= 0.25 - 1e-9, 'asymptote floor 0.25')
  assert.deepEqual(input.map(x => x.beatId), ['a', 'b', 'c', 'd'], 'input not mutated')
})
