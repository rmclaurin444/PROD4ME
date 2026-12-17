/**
 * Single source of truth for every tunable number in the recommendation
 * system. Nothing in lib/recommendations/** (or elsewhere) may hardcode a
 * weight, threshold, TTL, or page size — import the constant instead.
 */

/** How strong each engagement signal is. Keys must stay in sync with the
 *  Prisma `EngagementEventType` enum and the `EngagementEvent.type` column. */
export type EventTypeName =
  | 'PLAY_50'
  | 'PLAY_COMPLETE'
  | 'TAG_TAP'
  | 'LIKE'
  | 'SAVE'
  | 'FOLLOW_PRODUCER'
  | 'OFFER'
  | 'BUY'
  | 'COMMENT'
  | 'SKIP'
  | 'SHARE'
  | 'STREAM'

export const EVENT_WEIGHTS: Record<EventTypeName, number> = {
  PLAY_50: 1,
  PLAY_COMPLETE: 2,
  TAG_TAP: 2,
  LIKE: 3,
  SAVE: 4,
  FOLLOW_PRODUCER: 5,
  OFFER: 6,
  BUY: 6,
  COMMENT: 3,
  SKIP: -2,
  SHARE: 3,
  // streams are a display/count metric, not a taste signal
  STREAM: 0,
}

export const ALL_EVENT_TYPES = Object.keys(EVENT_WEIGHTS) as EventTypeName[]

/** Time-decay and signal windows (in days). */
export const DECAY_HALF_LIFE_DAYS = 30
export const EVENT_WINDOW_DAYS = 90
export const SEEN_EXCLUSION_DAYS = 7

/** Embedding geometry. */
export const VECTOR_DIM = 512

/** Final score blend for feed ranking. Must the four keys total 1.0. */
export const SCORE_WEIGHTS = {
  similarity: 0.6,
  producer: 0.2,
  recency: 0.1,
  popularity: 0.1,
} as const

/** Producer affinity multiplier applied to the similarity term. */
export const FOLLOW_BONUS = 0.15

/** Normalized producer affinity is clamped to this range so skips can never
 *  outweigh a perfect tag match. */
export const PRODUCER_AFFINITY_MIN = -1
export const PRODUCER_AFFINITY_MAX = 1

/** Cold-start blend: similarity from signup interest tags vs base score. */
export const COLD_SIMILARITY_WEIGHT = 0.5

/** Cold-start base score: weighted sum of popularity and recency (must total 1.0),
 *  so a zero-event beat keeps a non-zero recency contribution. */
export const COLD_POPULARITY_WEIGHT = 0.5
export const COLD_RECENCY_WEIGHT = 0.5

/** Feed shape: ranked slots first, then explore (unranked) slots. */
export const FEED_PAGE_SIZE = 10
export const FEED_RANKED_SLOTS = 8
export const FEED_EXPLORE_SLOTS = 2
/** Explore slot split: 1 random (zero-affinity gate) + 1 new-beat slot. */
export const FEED_EXPLORE_RANDOM_SLOTS = 1
export const FEED_NEW_BEAT_SLOTS = 1
/** New-beat slot: eligible beats with fewer impressions than this (all-time). */
export const NEW_BEAT_IMPRESSION_LIMIT = 50
/** Beta(ALPHA + p, BETA + n - p) draw priors for the new-beat slot. */
export const NEW_BEAT_ALPHA_PRIOR = 1
export const NEW_BEAT_BETA_PRIOR = 9
/** Event types that count as impressions (producer's own excluded). */
export const NEW_BEAT_IMPRESSION_EVENT_TYPES = ['STREAM', 'SKIP'] as const
/** Event types that count toward distinct positive users (p). */
export const NEW_BEAT_POSITIVE_EVENT_TYPES = ['LIKE', 'SAVE', 'COMMENT'] as const

/** Producer decay re-rank: factor = (1 - floor) * base^k + floor where k is
 *  the number of higher-scored beats by that producer (plus session beats). */
export const PRODUCER_DECAY_BASE = 0.5
export const PRODUCER_DECAY_FLOOR = 0.25

/** Baseline MMR diversity constants (eval baseline/Change2-only variants). */
export const DIVERSITY_LAMBDA = 0.7
export const MAX_BEATS_PER_PRODUCER = 2
export const NEW_PRODUCER_BONUS = 0.05
export const NEW_PRODUCER_EVENT_THRESHOLD = 10

/** Cold-start: below this many weighted events a user has no usable vector. */
export const COLD_START_MIN_EVENTS = 5

/** Recency score reaches 0 at this age (days). */
export const RECENCY_ZERO_DAYS = 60

/** Cursor cap: only the most recent ids ride on the cursor when encoding —
 *  older delivered beats stay excluded via the 7-day engagement rule. */
export const FEED_CURSOR_MAX_IDS = 300

/** Candidate pool size before ranking. */
export const CANDIDATE_LIMIT = 200

/** SKIP is logged when a beat has been visible for less than this long. */
export const SKIP_UNDER_MILLIS = 3000
