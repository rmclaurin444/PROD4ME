/** Seedable PRNG + weighted sampler for repeatable ranking tests. */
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
