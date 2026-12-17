import {
  NEW_BEAT_ALPHA_PRIOR,
  NEW_BEAT_BETA_PRIOR,
  NEW_BEAT_IMPRESSION_LIMIT,
} from './constants.ts'
import { sampleBeta, type Rng } from './random.ts'

export type NewBeatCandidate = {
  beatId: string
  /** all-time STREAM + SKIP event count, producer's own events excluded */
  impressions: number
  /** distinct users with LIKE/SAVE/COMMENT, producer's own excluded */
  positiveUsers: number
}

/** Beta parameters for a beat: Beta(1 + p, 9 + n - p), p capped at n. */
export function newBeatBetaParams(
  impressions: number,
  positiveUsers: number,
): { alpha: number; beta: number } {
  const p = Math.min(Math.max(positiveUsers, 0), Math.max(impressions, 0))
  return {
    alpha: NEW_BEAT_ALPHA_PRIOR + p,
    beta: NEW_BEAT_BETA_PRIOR + impressions - p,
  }
}

/**
 * Pick the beat with the highest Beta(1+p, 9+n-p) draw among eligible beats
 * under NEW_BEAT_IMPRESSION_LIMIT. Returns null when none qualify (caller
 * falls back to random explore).
 */
export function pickNewBeat<T extends NewBeatCandidate>(
  candidates: T[],
  rng: Rng,
): T | null {
  let best: T | null = null
  let bestDraw = -1
  for (const candidate of candidates) {
    if (candidate.impressions >= NEW_BEAT_IMPRESSION_LIMIT) continue
    const { alpha, beta } = newBeatBetaParams(candidate.impressions, candidate.positiveUsers)
    const draw = sampleBeta(rng, alpha, beta)
    if (draw > bestDraw) {
      bestDraw = draw
      best = candidate
    }
  }
  return best
}
