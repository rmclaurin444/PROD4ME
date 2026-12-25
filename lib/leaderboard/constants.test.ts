import { describe, expect, it } from 'vitest'
import { LEADERBOARD_SALES_POINTS_CAP, LEADERBOARD_WEIGHTS } from './constants'

describe('leaderboard weights', () => {
  it('ranks engagement ahead of sales', () => {
    expect(LEADERBOARD_WEIGHTS).toEqual({
      stream: 1,
      like: 3,
      comment: 4,
      share: 3,
      save: 4,
      purchase: 2,
      freeClaim: 2,
    })
  })

  it('counts paid purchases and free claims equally', () => {
    expect(LEADERBOARD_WEIGHTS.purchase).toBe(LEADERBOARD_WEIGHTS.freeClaim)
  })

  it('caps combined sales points per beat per week', () => {
    expect(LEADERBOARD_SALES_POINTS_CAP).toBe(10)
    const onePurchase = LEADERBOARD_WEIGHTS.purchase
    const oneLike = LEADERBOARD_WEIGHTS.like
    expect(onePurchase).toBeLessThan(oneLike)
    expect(Math.floor(LEADERBOARD_SALES_POINTS_CAP / onePurchase)).toBe(5)
  })
})
