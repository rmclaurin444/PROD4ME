import { PRODUCER_DECAY_BASE, PRODUCER_DECAY_FLOOR } from './constants.ts'

export type DecayCandidate = {
  beatId: string
  producerId: string
  score: number
}

export type DecayedCandidate<T extends DecayCandidate> = T & { adjustedScore: number }

/**
 * Producer decay re-rank, replacing MMR diversity.
 *
 * Candidates are sorted by score descending (scores clamped to >= 0 first).
 * Each beat is multiplied by `(1 - floor) * base^k + floor`, where k is the
 * number of higher-scored beats by the same producer before it plus the
 * producer's session-shown count (earlier pages). Results are re-sorted by the
 * decayed score; ties fall back to raw score then input order (deterministic).
 */
export function applyProducerDecay<T extends DecayCandidate>(
  candidates: T[],
  sessionProducerCounts: Record<string, number> = {},
): Array<DecayedCandidate<T>> {
  if (candidates.length === 0) return []

  const ordered = candidates
    .map((candidate, index) => ({
      candidate,
      rawScore: Math.max(0, candidate.score),
      inputIndex: index,
    }))
    .sort((a, b) => b.rawScore - a.rawScore || a.inputIndex - b.inputIndex)

  const seenByProducer = new Map<string, number>()
  for (const [producerId, count] of Object.entries(sessionProducerCounts)) {
    if (count > 0) seenByProducer.set(producerId, count)
  }

  const decayed = ordered.map((entry, scoreOrder) => {
    const k = seenByProducer.get(entry.candidate.producerId) ?? 0
    seenByProducer.set(entry.candidate.producerId, k + 1)
    const factor =
      (1 - PRODUCER_DECAY_FLOOR) * Math.pow(PRODUCER_DECAY_BASE, k) + PRODUCER_DECAY_FLOOR
    return {
      candidate: { ...entry.candidate, adjustedScore: entry.rawScore * factor },
      rawScore: entry.rawScore,
      scoreOrder,
      inputIndex: entry.inputIndex,
    }
  })

  decayed.sort(
    (a, b) =>
      b.candidate.adjustedScore - a.candidate.adjustedScore ||
      b.rawScore - a.rawScore ||
      a.scoreOrder - b.scoreOrder ||
      a.inputIndex - b.inputIndex,
  )

  return decayed.map(entry => entry.candidate)
}
