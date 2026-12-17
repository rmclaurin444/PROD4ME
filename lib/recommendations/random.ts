/** Seedable PRNG + beta sampler for repeatable ranking tests. */
export type Rng = () => number

/** mulberry32 — tiny seeded PRNG returning floats in [0, 1). */
export function createRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seed used when the caller does not provide one. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 0x100000000) >>> 0
}

function sampleStandardNormal(rng: Rng): number {
  // Box-Muller
  let u = 0
  let v = 0
  while (u === 0) u = rng()
  while (v === 0) v = rng()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

function sampleGamma(rng: Rng, shape: number): number {
  if (shape < 1) {
    return sampleGamma(rng, shape + 1) * Math.pow(rng(), 1 / shape)
  }
  const d = shape - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (;;) {
    let x: number
    let v: number
    do {
      x = sampleStandardNormal(rng)
      v = 1 + c * x
    } while (v <= 0)
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x * x * x * x) return d * v
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Sample Beta(alpha, beta) via two gamma draws. */
export function sampleBeta(rng: Rng, alpha: number, beta: number): number {
  const x = sampleGamma(rng, alpha)
  const y = sampleGamma(rng, beta)
  return x / (x + y)
}

/** Weighted random sample without replacement (seeded when rng supplied). */
export function weightedSample<T>(
  items: Array<{ item: T; weight: number }>,
  count: number,
  rng: Rng = Math.random,
): T[] {
  const pool = items.map(entry => ({ ...entry, weight: Math.max(entry.weight, 1e-6) }))
  const out: T[] = []
  while (out.length < count && pool.length > 0) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0)
    let roll = rng() * total
    let pickedIndex = pool.length - 1
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i]!.weight
      if (roll <= 0) {
        pickedIndex = i
        break
      }
    }
    out.push(pool[pickedIndex]!.item)
    pool.splice(pickedIndex, 1)
  }
  return out
}
