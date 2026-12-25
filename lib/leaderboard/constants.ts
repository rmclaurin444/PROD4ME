/**
 * Weekly leaderboard tuning — separate from the recommendation weights on
 * purpose: these numbers rank a week's engagement, they do not shape taste
 * vectors.
 */
export const LEADERBOARD_WEIGHTS = {
  stream: 1,
  like: 3,
  comment: 4,
  share: 3,
  save: 4,
  purchase: 2,
  freeClaim: 2,
} as const

/** Paid purchases and free claims share one pool, capped per beat per week. */
export const LEADERBOARD_SALES_POINTS_CAP = 10

export const LEADERBOARD_TOP_N = 50

/** Weeks are Monday 00:00 → Sunday 23:59 in this timezone. */
export const LEADERBOARD_TZ = 'America/New_York'
