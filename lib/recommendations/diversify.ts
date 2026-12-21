import {
  DIVERSITY_LAMBDA,
  MAX_BEATS_PER_PRODUCER,
  NEW_PRODUCER_BONUS,
  NEW_PRODUCER_EVENT_THRESHOLD,
} from './constants.ts'

export type DiversityCandidate = {
  beatId: string
  producerId: string
  tags: string[]
  score: number
}

export type DiversityContext = {
  /** beatId -> impression proxy count (engagement rows / views) */
  beatImpressions?: Record<string, number>
  /** producerId -> total engagement events across their catalog */
  producerEvents?: Record<string, number>
}

/** Cosine similarity of two tag sets (multi-hot over tag names). */
function tagSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0
  const setA = new Set(a)
  const setB = new Set(b)
  let overlap = 0
  for (const tag of setA) {
    if (setB.has(tag)) overlap += 1
  }
  if (overlap === 0) return 0
  return overlap / Math.sqrt(setA.size * setB.size)
}

function exposureBonus(candidate: DiversityCandidate, context: DiversityContext): number {
  const producerEvents = context.producerEvents?.[candidate.producerId] ?? 0
  if (producerEvents >= NEW_PRODUCER_EVENT_THRESHOLD) return 0
  const impressions = context.beatImpressions?.[candidate.beatId] ?? 0
  return NEW_PRODUCER_BONUS / (1 + impressions)
}

export function diversify<T extends DiversityCandidate>(
  candidates: T[],
  limit: number,
  context: DiversityContext = {},
  lambda: number = DIVERSITY_LAMBDA,
  maxPerProducer: number = MAX_BEATS_PER_PRODUCER,
): T[] {
  if (limit <= 0 || candidates.length === 0) return []

  const remaining = [...candidates]
  const picked: T[] = []
  const producerCounts = new Map<string, number>()

  const runPass = (respectCap: boolean) => {
    while (picked.length < limit && remaining.length > 0) {
      let bestIndex = -1
      let bestValue = -Infinity
      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i]!
        if (respectCap && (producerCounts.get(candidate.producerId) ?? 0) >= maxPerProducer) {
          continue
        }
        const relevance = candidate.score + exposureBonus(candidate, context)
        let maxSimilarity = 0
        for (const chosen of picked) {
          const similarity = tagSimilarity(candidate.tags, chosen.tags)
          if (similarity > maxSimilarity) maxSimilarity = similarity
        }
        const value = lambda * relevance - (1 - lambda) * maxSimilarity
        if (value > bestValue) {
          bestValue = value
          bestIndex = i
        }
      }
      if (bestIndex < 0) break
      const chosen = remaining.splice(bestIndex, 1)[0]!
      picked.push(chosen)
      producerCounts.set(chosen.producerId, (producerCounts.get(chosen.producerId) ?? 0) + 1)
    }
  }

  runPass(true)
  if (picked.length < limit) runPass(false)
  return picked
}

/** Random explore/top-up sampling that respects producer counts already used
 *  on the page. Picks under the cap first; relaxes only when the remaining
 *  pool cannot otherwise fill the requested slots. */
export function pickExploreWithProducerCap<T extends { producerId: string }>(
  pool: readonly T[],
  limit: number,
  initialProducerCounts: Record<string, number> = {},
  maxPerProducer: number = MAX_BEATS_PER_PRODUCER,
  rng: () => number = Math.random,
): { picked: T[]; producerCounts: Record<string, number> } {
  const remaining = [...pool]
  const producerCounts = { ...initialProducerCounts }
  const picked: T[] = []
  if (limit <= 0 || remaining.length === 0) return { picked, producerCounts }

  const fill = (respectCap: boolean) => {
    while (picked.length < limit && remaining.length > 0) {
      const eligible: number[] = []
      for (let i = 0; i < remaining.length; i++) {
        const item = remaining[i]!
        if (!respectCap || (producerCounts[item.producerId] ?? 0) < maxPerProducer) {
          eligible.push(i)
        }
      }
      if (eligible.length === 0) return
      const index = Math.min(eligible.length - 1, Math.floor(rng() * eligible.length))
      const pickIndex = eligible[index]!
      const [chosen] = remaining.splice(pickIndex, 1)
      if (!chosen) return
      picked.push(chosen)
      producerCounts[chosen.producerId] = (producerCounts[chosen.producerId] ?? 0) + 1
    }
  }

  fill(true)
  if (picked.length < limit) fill(false)
  return { picked, producerCounts }
}
