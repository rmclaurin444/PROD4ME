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
  | 'LISTEN'
  | 'REPLAY'
  | 'NOT_INTERESTED'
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
  // Partial listen (3 s to half): positive taste signal, smaller than PLAY_50
  LISTEN: 0.5,
  // Beat looped and played again — strong repeat-listen signal
  REPLAY: 2,
  // Explicit "Not interested": stronger negative than SKIP, hides beat permanently
  NOT_INTERESTED: -6,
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

/** Baseline MMR diversity constants. */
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

/** Max candidates returned by one feed candidate-selection call. */
export const FEED_CANDIDATE_LIMIT = 400

/** SKIP is logged when a beat has been visible for less than this long. */
export const SKIP_UNDER_MILLIS = 3000

/** Partial-listen signal: one LISTEN event per view once playback reaches this
 *  many seconds (before PLAY_50/PLAY_COMPLETE), carrying the listen percentage
 *  rounded to LISTEN_PCT_BUCKET_SIZE in metadata.listenPct. */
export const LISTEN_MIN_SECONDS = 3
export const LISTEN_PCT_BUCKET_SIZE = 10

/** REPLAY fires once per completed loop (capped per view), when playback wraps
 *  from within this many seconds of the end back to within this many seconds
 *  of the start. Seeks are excluded in the seek handler. */
export const REPLAY_WRAP_EPSILON_SECONDS = 1
export const REPLAY_MAX_PER_VIEW = 3
