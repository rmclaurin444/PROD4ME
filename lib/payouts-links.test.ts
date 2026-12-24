import { describe, expect, it, vi } from 'vitest'
import type Stripe from 'stripe'
import { createBankUpdateLink, createOnboardingLink } from './payouts'

function fakeStripe() {
  const create = vi.fn(async () => ({ url: 'https://connect.stripe.com/test-link' }))
  return {
    create,
    stripe: { v2: { core: { accountLinks: { create } } } } as unknown as Stripe,
  }
}

describe('Stripe Account Links for Express accounts', () => {
  it('onboards and updates active accounts with account_onboarding links', async () => {
    const { stripe, create } = fakeStripe()
    await expect(
      createOnboardingLink(stripe, 'acct_1', 'https://prod4me.com'),
    ).resolves.toBe('https://connect.stripe.com/test-link')
    expect(create).toHaveBeenCalledWith({
      account: 'acct_1',
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          refresh_url: 'https://prod4me.com/api/payouts/onboard/refresh',
          return_url: 'https://prod4me.com/?view=dashboard&payouts=return',
          collection_options: { fields: 'eventually_due' },
        },
      },
    })
  })

  it('uses account_onboarding for bank updates (account_update is rejected for Express)', async () => {
    const { stripe, create } = fakeStripe()
    await expect(
      createBankUpdateLink(stripe, 'acct_1', 'https://prod4me.com'),
    ).resolves.toBe('https://connect.stripe.com/test-link')
    expect(create).toHaveBeenCalledWith({
      account: 'acct_1',
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          refresh_url: 'https://prod4me.com/api/payouts/onboard/refresh',
          return_url: 'https://prod4me.com/?view=dashboard&payouts=bank',
          collection_options: { fields: 'eventually_due' },
        },
      },
    })
  })
})
