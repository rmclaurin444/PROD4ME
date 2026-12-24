/**
 * Prompt 17 tests: producer payouts with Stripe Connect.
 * Run:
 *   node --env-file=.env --test scripts/payouts.test.ts
 *
 * Stripe is never called: a fake client records the Accounts v2 / Account
 * Links requests the app makes. Database fixtures (zm-payout-* users) clean
 * themselves up.
 *
 * Coverage:
 *   1) platform fee: rounding to whole cents, bounds, PLATFORM_FEE_PERCENT
 *      parsing and the startup check (0–50)
 *   2) Accounts v2 status mapping → NOT_STARTED / PENDING / ACTIVE /
 *      ACTION_REQUIRED
 *   3) connected account creation: marketplace parameters (recipient
 *      configuration, Express dashboard, platform collects fees and covers
 *      losses), one account per producer even with concurrent first calls,
 *      reuse afterwards
 *   4) onboarding / update / dashboard Account Link parameters, the APP_URL
 *      rules (https anywhere, http://localhost outside production only) and
 *      the advice given when Stripe rejects the return URL
 *   5) syncPayoutsStatus saves the mapped status
 *   6) refunds: recorded once, license removed, exclusive back on sale,
 *      refunded payments excluded from earnings; refund parameters reverse
 *      the transfer and the fee only for destination charges
 *   7) sale email shows the producer's earnings
 *   8) startup check: STRIPE_CONNECT_WEBHOOK_SECRET required with a Stripe key
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import type Stripe from 'stripe'

const { prisma } = await import('../lib/prisma.ts')
const payouts = await import('../lib/payouts.ts')
const { recordRefund, refundParams } = await import('../lib/refunds.ts')
const { platformFeeErrors, missingEnv } = await import('../lib/env.ts')
const { saleNoticeEmail } = await import('../lib/emails/sale.ts')

// ---- fixtures -------------------------------------------------------------
const stamp = Date.now().toString(36)
const PREFIX = 'zm-payout-'

async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
}
await cleanup()

let n = 0
async function makeUser(role: 'PRODUCER' | 'ARTIST', extra: Record<string, unknown> = {}) {
  n += 1
  return prisma.user.create({
    data: {
      username: `zp_${n}_${stamp}`.slice(0, 20),
      email: `${PREFIX}${n}-${stamp}@test.dev`,
      name: `Payout Test ${n}`,
      password: 'x',
      role,
      emailVerifiedAt: new Date(),
      ...extra,
    },
  })
}

after(async () => {
  await cleanup()
  await prisma.$disconnect()
})

/** Fake Stripe client: records v2 calls, answers like the API would. */
function fakeStripe(opts: { account?: Record<string, unknown>; createDelayMs?: number } = {}) {
  const calls: { method: string; params: unknown; options?: unknown }[] = []
  let created = 0
  const client = {
    v2: {
      core: {
        accounts: {
          async create(params: unknown, options?: unknown) {
            calls.push({ method: 'accounts.create', params, options })
            created += 1
            if (opts.createDelayMs) await new Promise(resolve => setTimeout(resolve, opts.createDelayMs))
            return { id: `acct_test_${stamp}_${created}`, ...(opts.account ?? {}) }
          },
          async retrieve(id: string, params: unknown) {
            calls.push({ method: 'accounts.retrieve', params: { id, ...(params as object) } })
            return { id, ...(opts.account ?? {}) }
          },
        },
        accountLinks: {
          async create(params: unknown) {
            calls.push({ method: 'accountLinks.create', params })
            return { url: `https://connect.stripe.com/setup/test/${calls.length}` }
          },
        },
      },
    },
  }
  return { stripe: client as unknown as Stripe, calls }
}

const activeAccount = {
  configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'active', status_details: [] } } } } },
  requirements: { entries: [] },
}

// ---- 1) fee ---------------------------------------------------------------
test('1) platform fee rounds to whole cents and stays within bounds', () => {
  // Prompt 19: the rate is basis points (1000 bps = 10%, 1200 = 12%)
  assert.equal(payouts.platformFeeCents(2500, 1000), 250)
  assert.equal(payouts.platformFeeCents(999, 1000), 100) // 99.9 → 100
  assert.equal(payouts.platformFeeCents(1005, 1000), 101) // 100.5 → 101
  assert.equal(payouts.platformFeeCents(3000, 1200), 360) // the 12% default
  assert.equal(payouts.platformFeeCents(1234, 1250), 154) // 154.25 → 154
  assert.equal(payouts.platformFeeCents(5000, 0), 0)
  assert.equal(payouts.platformFeeCents(5000, 3000), 1500)
  assert.equal(payouts.platformFeeCents(0, 1000), 0)
  assert.deepEqual(payouts.splitPayment(3500, 1000), { applicationFeeCents: 350, producerAmountCents: 3150 })
  const odd = payouts.splitPayment(4999, 1500)
  assert.equal(odd.applicationFeeCents + odd.producerAmountCents, 4999)

  // Prompt 19: the percent env var's default is 12 (the fallback fee rate)
  assert.equal(payouts.parsePlatformFeePercent(undefined), 12)
  assert.equal(payouts.parsePlatformFeePercent(''), 12)
  assert.equal(payouts.parsePlatformFeePercent('12.5'), 12.5)
  assert.equal(payouts.parsePlatformFeePercent('0'), 0)
  assert.equal(payouts.parsePlatformFeePercent('51'), null)
  assert.equal(payouts.parsePlatformFeePercent('-1'), null)
  assert.equal(payouts.parsePlatformFeePercent('ten'), null)

  assert.deepEqual(platformFeeErrors(undefined), [])
  assert.deepEqual(platformFeeErrors('10'), [])
  assert.match(platformFeeErrors('75')[0] ?? '', /0 to 50/)
  assert.match(platformFeeErrors('abc')[0] ?? '', /0 to 50/)
})

// ---- 2) status mapping ----------------------------------------------------
test('2) Accounts v2 → payout status', () => {
  const map = payouts.mapAccountToPayoutsStatus
  assert.equal(map(null), 'NOT_STARTED')
  assert.equal(map(activeAccount), 'ACTIVE')
  // active capability wins even with eventually-due requirements
  assert.equal(
    map({
      ...activeAccount,
      requirements: { entries: [{ awaiting_action_from: 'user', minimum_deadline: { status: 'eventually_due' } }] },
    }),
    'ACTIVE'
  )
  // fresh account, onboarding not finished
  assert.equal(
    map({
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'restricted', status_details: [{ code: 'requirements_past_due' }] } } } } },
      requirements: { entries: [{ awaiting_action_from: 'user', minimum_deadline: { status: 'currently_due' } }] },
    }),
    'ACTION_REQUIRED'
  )
  // everything submitted, Stripe verifying
  assert.equal(
    map({
      configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'pending', status_details: [{ code: 'requirements_pending_verification' }] } } } } },
      requirements: { entries: [{ awaiting_action_from: 'stripe', minimum_deadline: { status: 'currently_due' } }] },
    }),
    'PENDING'
  )
  assert.equal(
    map({ configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { status: 'rejected' } } } } } }),
    'ACTION_REQUIRED'
  )
  assert.equal(map({}), 'PENDING')

  assert.equal(payouts.acceptsPayments({ stripeAccountId: 'acct_1', payoutsStatus: 'ACTIVE' }), true)
  assert.equal(payouts.acceptsPayments({ stripeAccountId: null, payoutsStatus: 'ACTIVE' }), false)
  assert.equal(payouts.acceptsPayments({ stripeAccountId: 'acct_1', payoutsStatus: 'PENDING' }), false)
})

// ---- 3) account creation --------------------------------------------------
test('3) connected account: marketplace params, one per producer, reused', async () => {
  const producer = await makeUser('PRODUCER')
  const { stripe, calls } = fakeStripe({ createDelayMs: 30 })

  // two concurrent first calls (double click) → both resolve to the saved account
  const [a, b] = await Promise.all([
    payouts.ensureConnectedAccount(stripe, producer),
    payouts.ensureConnectedAccount(stripe, producer),
  ])
  const saved = await prisma.user.findUniqueOrThrow({ where: { id: producer.id } })
  assert.ok(saved.stripeAccountId)
  assert.equal(a, saved.stripeAccountId)
  assert.equal(b, saved.stripeAccountId)

  const creates = calls.filter(call => call.method === 'accounts.create')
  // same idempotency key, so Stripe itself returns one account for both
  for (const call of creates) {
    assert.deepEqual(call.options, { idempotencyKey: `connect-account-${producer.id}` })
  }
  const params = creates[0]!.params as Record<string, any>
  assert.equal(params.contact_email, producer.email)
  assert.equal(params.display_name, producer.username)
  assert.equal(params.dashboard, 'express')
  assert.deepEqual(params.identity, { country: 'us' })
  assert.deepEqual(params.configuration, {
    recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
  })
  assert.deepEqual(params.defaults.responsibilities, { fees_collector: 'application', losses_collector: 'application' })
  assert.deepEqual(params.include, ['configuration.recipient', 'requirements'])
  assert.equal(params.metadata.userId, producer.id)
  assert.equal(JSON.stringify(params).includes('password'), false)

  // later calls reuse the saved account without calling Stripe
  const before = calls.length
  const again = await payouts.ensureConnectedAccount(stripe, { ...producer, stripeAccountId: saved.stripeAccountId })
  assert.equal(again, saved.stripeAccountId)
  assert.equal(calls.length, before)
})

// ---- 4) links -------------------------------------------------------------
test('4) Account Links: onboarding, update (Express-safe), bank, dashboard; HTTPS required', async () => {
  const { stripe, calls } = fakeStripe()
  const app = 'https://prod4me.example'

  await payouts.createOnboardingLink(stripe, 'acct_x', app)
  await payouts.createOnboardingLink(stripe, 'acct_x', app)
  await payouts.createBankUpdateLink(stripe, 'acct_x', app)
  await payouts.createDashboardLink(stripe, 'acct_x', app)
  const [onboard, update, bank, dashboard] = calls.map(call => call.params as Record<string, any>)

  assert.deepEqual(onboard, {
    account: 'acct_x',
    use_case: {
      type: 'account_onboarding',
      account_onboarding: {
        refresh_url: `${app}/api/payouts/onboard/refresh`,
        return_url: `${app}/?view=dashboard&payouts=return`,
        collection_options: { fields: 'eventually_due' },
      },
    },
  })
  // Express accounts reject account_update; both update paths stay on
  // account_onboarding.
  assert.equal(update!.use_case.type, 'account_onboarding')
  assert.equal(update!.use_case.account_onboarding.return_url, `${app}/?view=dashboard&payouts=return`)
  assert.equal(bank!.use_case.type, 'account_onboarding')
  assert.equal(bank!.use_case.account_onboarding.return_url, `${app}/?view=dashboard&payouts=bank`)
  assert.deepEqual(dashboard!.use_case, {
    type: 'account_dashboard',
    account_dashboard: { refresh_url: `${app}/api/payouts/dashboard-link` },
  })

  // APP_URL rules. https is always fine. http://localhost is allowed OUTSIDE
  // production, because refusing it made payout setup impossible on a dev
  // machine; it is still refused in production, and any other http:// host is
  // refused everywhere.
  const savedEnv = process.env.NODE_ENV
  try {
    ;(process.env as Record<string, string>).NODE_ENV = 'development'
    assert.equal(payouts.assertHttpsAppUrl(app), null)
    assert.equal(payouts.assertHttpsAppUrl('http://localhost:3000'), null)
    assert.equal(payouts.assertHttpsAppUrl('http://127.0.0.1:3000/'), null)
    assert.match(payouts.assertHttpsAppUrl('http://staging.example.com') ?? '', /https/)

    ;(process.env as Record<string, string>).NODE_ENV = 'production'
    assert.equal(payouts.assertHttpsAppUrl(app), null)
    assert.match(payouts.assertHttpsAppUrl('http://localhost:3000') ?? '', /https/)
  } finally {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = savedEnv
  }

  assert.equal(payouts.isLocalAppUrl('http://localhost'), true)
  assert.equal(payouts.isLocalAppUrl('http://127.0.0.1:3000'), true)
  assert.equal(payouts.isLocalAppUrl('http://localhost.evil.com'), false)
  assert.equal(payouts.isLocalAppUrl('https://prod4me.example'), false)

  // A return URL Stripe rejects becomes advice, not "try again in a moment".
  assert.match(
    payouts.onboardingUrlHelp({ message: 'Invalid return_url: not a valid URL' }, 'http://localhost:3000') ?? '',
    /APP_URL|tunnel/
  )
  assert.equal(payouts.onboardingUrlHelp({ message: 'card_declined' }, 'http://localhost:3000'), null)
})

// ---- 5) sync --------------------------------------------------------------
test('5) syncPayoutsStatus saves the mapped status', async () => {
  const producer = await makeUser('PRODUCER', { stripeAccountId: `acct_sync_${stamp}` })
  const { stripe, calls } = fakeStripe({ account: activeAccount })
  assert.equal(await payouts.syncPayoutsStatus(stripe, `acct_sync_${stamp}`), 'ACTIVE')
  const saved = await prisma.user.findUniqueOrThrow({ where: { id: producer.id } })
  assert.equal(saved.payoutsStatus, 'ACTIVE')
  assert.deepEqual((calls[0]!.params as Record<string, unknown>).include, ['configuration.recipient', 'requirements'])
})

// ---- 6) refunds -----------------------------------------------------------
test('6) refunds: recorded once, license removed, exclusive back on sale, earnings exclude it', async () => {
  const producer = await makeUser('PRODUCER', { stripeAccountId: `acct_ref_${stamp}`, payoutsStatus: 'ACTIVE' })
  const artist = await makeUser('ARTIST')
  const beat = await prisma.beat.create({
    data: {
      title: `ZP Beat ${stamp}`,
      audioKey: 'zp/none.mp3',
      price: 25,
      exclusivePriceCents: 20000,
      exclusiveSold: true,
      producerId: producer.id,
    },
  })
  const split = payouts.splitPayment(20000, 1000)
  const paid = async (licenseType: 'EXCLUSIVE' | 'NON_EXCLUSIVE', amountCents: number) => {
    const s = payouts.splitPayment(amountCents, 1000)
    const payment = await prisma.payment.create({
      data: {
        stripeSessionId: `cs_test_zp_${stamp}_${licenseType}`,
        stripePaymentIntentId: `pi_test_zp_${stamp}_${licenseType}`,
        amountCents,
        status: 'SUCCEEDED',
        beatId: beat.id,
        artistId: artist.id,
        licenseType,
        producerId: producer.id,
        ...s,
      },
    })
    await prisma.license.create({
      data: { beatId: beat.id, artistId: artist.id, licenseType, pricePaidCents: amountCents, paymentId: payment.id },
    })
    return payment
  }
  const exclusive = await paid('EXCLUSIVE', 20000)
  await paid('NON_EXCLUSIVE', 2500)

  const before = await payouts.producerEarnings(producer.id)
  assert.equal(before.allTimeCents, split.producerAmountCents + 2250)
  assert.equal(before.allTimeSales, 2)

  assert.deepEqual(await recordRefund(exclusive.id), { recorded: true })
  assert.deepEqual(await recordRefund(exclusive.id), { recorded: false }) // webhook after admin refund

  const row = await prisma.payment.findUniqueOrThrow({ where: { id: exclusive.id } })
  assert.equal(row.status, 'REFUNDED')
  assert.ok(row.refundedAt)
  assert.equal(await prisma.license.count({ where: { paymentId: exclusive.id } }), 0, 'license removed')
  assert.equal(await prisma.license.count({ where: { beatId: beat.id } }), 1, 'other license kept')
  const beatAfter = await prisma.beat.findUniqueOrThrow({ where: { id: beat.id } })
  assert.equal(beatAfter.exclusiveSold, false, 'exclusive back on sale')

  const after = await payouts.producerEarnings(producer.id)
  assert.equal(after.allTimeCents, 2250)
  assert.equal(after.allTimeSales, 1)

  assert.deepEqual(refundParams({ stripePaymentIntentId: 'pi_1', producerId: producer.id }), {
    payment_intent: 'pi_1',
    reverse_transfer: true,
    refund_application_fee: true,
  })
  // payments from before Connect have no transfer to reverse
  assert.deepEqual(refundParams({ stripePaymentIntentId: 'pi_2', producerId: null }), { payment_intent: 'pi_2' })
})

// ---- 7) sale email --------------------------------------------------------
test('7) sale email shows what the producer earned', () => {
  const email = saleNoticeEmail({
    beatTitle: 'Night Drive',
    buyerUsername: 'artist1',
    licenseType: 'NON_EXCLUSIVE',
    amountCents: 2500,
    producerAmountCents: 2250,
    date: new Date('2026-11-25T15:00:00Z'),
    testMode: true,
  })
  assert.ok(email.lines.some(line => line.includes('You earned <b>$22.50</b> after the PROD4ME fee')))
  assert.ok(email.rows?.some(([label, value]) => label === 'You earned' && value === '$22.50'))
  assert.ok(email.rows?.some(([label, value]) => label === 'Sale price' && value === '$25.00'))

  // payments from before Connect: no earnings line
  const legacy = saleNoticeEmail({
    beatTitle: 'Old',
    buyerUsername: 'a',
    licenseType: 'NON_EXCLUSIVE',
    amountCents: 2500,
    producerAmountCents: null,
    date: new Date(),
    testMode: false,
  })
  assert.equal(legacy.lines.length, 1)
})

// ---- 8) env ---------------------------------------------------------------
test('8) STRIPE_CONNECT_WEBHOOK_SECRET is required when a Stripe key is set', () => {
  const saved = { key: process.env.STRIPE_SECRET_KEY, secret: process.env.STRIPE_CONNECT_WEBHOOK_SECRET }
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_test_x'
    delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET
    assert.ok(missingEnv().some(name => name.startsWith('STRIPE_CONNECT_WEBHOOK_SECRET')))
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = 'whsec_x'
    assert.ok(!missingEnv().some(name => name.startsWith('STRIPE_CONNECT_WEBHOOK_SECRET')))
    delete process.env.STRIPE_SECRET_KEY
    delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET
    assert.ok(!missingEnv().some(name => name.startsWith('STRIPE_CONNECT_WEBHOOK_SECRET')))
  } finally {
    if (saved.key === undefined) delete process.env.STRIPE_SECRET_KEY
    else process.env.STRIPE_SECRET_KEY = saved.key
    if (saved.secret === undefined) delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET
    else process.env.STRIPE_CONNECT_WEBHOOK_SECRET = saved.secret
  }
})
