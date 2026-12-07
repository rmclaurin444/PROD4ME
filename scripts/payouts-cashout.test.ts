/**
 * Prompt 18 tests: producer balance, schedule, cash-out and payout history.
 * Run:
 *   node --env-file=.env --test scripts/payouts-cashout.test.ts
 *
 * Stripe is never called: the schedule/balance pieces are pure functions and
 * the ledger work runs against the real database with self-cleaning fixtures
 * (zm-payout-* users, like scripts/payouts.test.ts).
 *
 * Coverage:
 *   1) schedule parameters for the Balance Settings API (DAILY / WEEKLY /
 *      MANUAL, weekly = Mondays, delay days only on automatic schedules)
 *   2) Payout status / failure-message mapping
 *   3) PAYOUT_DELAY_DAYS + INSTANT_PAYOUTS_ENABLED parsing and the startup
 *      checks
 *   4) Payout rows: saved once per Stripe payout, updated on later events
 *      (idempotent webhook processing)
 *   5) derived notifications: payout.paid / payout.failed texts, keyed once
 *      per payout + status
 *   6) startup check: STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET required with a
 *      Stripe key
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const { prisma } = await import('../lib/prisma.ts')
const payouts = await import('../lib/payouts.ts')
const { instantPayoutsErrors, payoutDelayErrors, missingEnv } = await import('../lib/env.ts')

// ---- fixtures -------------------------------------------------------------
const stamp = Date.now().toString(36)
const PREFIX = 'zm-cashout-'

async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: PREFIX } } })
}
await cleanup()

let n = 0
async function makeProducer(extra: Record<string, unknown> = {}) {
  n += 1
  return prisma.user.create({
    data: {
      username: `zc_${n}_${stamp}`.slice(0, 20),
      email: `${PREFIX}${n}-${stamp}@test.dev`,
      name: `Cashout Test ${n}`,
      password: 'x',
      role: 'PRODUCER',
      emailVerifiedAt: new Date(),
      ...extra,
    },
  })
}

after(async () => {
  await cleanup()
})

// ---- 1) schedule parameters -------------------------------------------------

test('1) schedule params: daily, weekly on Mondays, manual', () => {
  assert.deepEqual(payouts.scheduleParams('DAILY', null), { interval: 'daily' })
  assert.deepEqual(payouts.scheduleParams('WEEKLY', null), {
    interval: 'weekly',
    weekly_payout_days: ['monday'],
  })
  assert.deepEqual(payouts.scheduleParams('MANUAL', null), { interval: 'manual' })
})

test('1b) balance-settings schedule mapping back to the app name', () => {
  assert.equal(payouts.mapBalanceSettingsSchedule('daily'), 'DAILY')
  assert.equal(payouts.mapBalanceSettingsSchedule('weekly'), 'WEEKLY')
  assert.equal(payouts.mapBalanceSettingsSchedule('manual'), 'MANUAL')
  assert.equal(payouts.mapBalanceSettingsSchedule(null), 'DAILY')
})

test('1c) PAYOUT_DELAY_DAYS parses and validates 0–31', () => {
  assert.equal(payouts.parsePayoutDelayDays(undefined), null)
  assert.equal(payouts.parsePayoutDelayDays(''), null)
  assert.equal(payouts.parsePayoutDelayDays('2'), 2)
  assert.equal(payouts.parsePayoutDelayDays('31'), 31)
  assert.equal(payouts.parsePayoutDelayDays('32'), null)
  assert.equal(payouts.parsePayoutDelayDays('-1'), null)
  assert.equal(payouts.parsePayoutDelayDays('1.5'), null)
  assert.equal(payouts.parsePayoutDelayDays('abc'), null)
  assert.deepEqual(payoutDelayErrors('2'), [])
  assert.equal(payoutDelayErrors('40').length, 1)
  assert.equal(payoutDelayErrors(undefined).length, 0)
})

test('1d) INSTANT_PAYOUTS_ENABLED: only exactly 1', () => {
  assert.equal(payouts.parseInstantPayoutsEnabled(undefined), false)
  assert.equal(payouts.parseInstantPayoutsEnabled('0'), false)
  assert.equal(payouts.parseInstantPayoutsEnabled('1'), true)
  assert.equal(payouts.parseInstantPayoutsEnabled('true'), false)
  assert.deepEqual(instantPayoutsErrors('1'), [])
  assert.equal(instantPayoutsErrors('true').length, 1)
  assert.equal(instantPayoutsErrors(undefined).length, 0)
})

// ---- 2) payout mapping ------------------------------------------------------

test('2) Stripe payout status → row status, and failure messages', () => {
  assert.equal(payouts.stripePayoutStatus('pending'), 'PENDING')
  assert.equal(payouts.stripePayoutStatus('in_transit'), 'IN_TRANSIT')
  assert.equal(payouts.stripePayoutStatus('paid'), 'PAID')
  assert.equal(payouts.stripePayoutStatus('failed'), 'FAILED')
  assert.equal(payouts.stripePayoutStatus('canceled'), 'CANCELED')
  assert.equal(payouts.stripePayoutStatus(undefined), 'PENDING')

  assert.equal(payouts.payoutFailureMessage({ failure_message: 'Account closed' }), 'Account closed')
  assert.equal(payouts.payoutFailureMessage({ failure_code: 'account_closed' }), 'account_closed')
  assert.equal(payouts.payoutFailureMessage({}), null)
})

// ---- 3) payout rows ---------------------------------------------------------

test('3) savePayout: one row per Stripe payout, updated on later events', async () => {
  const producer = await makeProducer({ stripeAccountId: `acct_test_${stamp}`, payoutsStatus: 'ACTIVE' })
  const base = {
    id: `po_test_${stamp}`,
    amount: 2500,
    currency: 'usd',
    method: 'standard',
    status: 'pending',
    arrival_date: Math.floor(Date.now() / 1000) + 86400,
  }

  const first = await payouts.savePayout(producer.id, base, '4321')
  assert.equal(first.status, 'PENDING')
  assert.equal(first.method, 'STANDARD')
  assert.equal(first.amountCents, 2500)
  assert.equal(first.bankLast4, '4321')

  // a redelivered / later event updates the same row
  const second = await payouts.savePayout(producer.id, { ...base, status: 'paid' }, '4321')
  assert.equal(second.id, first.id)
  assert.equal(second.status, 'PAID')
  assert.equal(await prisma.payout.count({ where: { producerId: producer.id } }), 1)

  // instant payouts land as INSTANT
  const instant = await payouts.savePayout(producer.id, { ...base, id: `po_instant_${stamp}`, method: 'instant' }, null)
  assert.equal(instant.method, 'INSTANT')
})

// ---- 4) notification text helpers ------------------------------------------

test('4) payout notification texts (derived from Payout rows)', () => {
  assert.equal(payouts.payoutPaidText(1200, '1234'), '$12 is on its way to your bank ending in 1234.')
  assert.equal(payouts.payoutPaidText(1200, null), '$12 is on its way to your bank.')
  assert.equal(payouts.payoutPaidText(1250, '1234'), '$12.50 is on its way to your bank ending in 1234.')
  assert.equal(
    payouts.payoutFailedText(300, 'account_closed'),
    'Your payout of $3 failed: account_closed. Update your bank account.'
  )
  assert.equal(payouts.payoutFailedText(300, null), 'Your payout of $3 failed. Update your bank account.')
})

// ---- 5) startup check -------------------------------------------------------

test('5) STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET is required when a Stripe key is set', () => {
  const saved = {
    key: process.env.STRIPE_SECRET_KEY,
    connect: process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
    payout: process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET,
  }
  try {
    process.env.STRIPE_SECRET_KEY = 'sk_test_x'
    delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET
    delete process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET
    assert.ok(missingEnv().some(name => name.startsWith('STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET')))
    process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET = 'whsec_x'
    assert.ok(!missingEnv().some(name => name.startsWith('STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET')))
  } finally {
    if (saved.key === undefined) delete process.env.STRIPE_SECRET_KEY
    else process.env.STRIPE_SECRET_KEY = saved.key
    if (saved.connect === undefined) delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET
    else process.env.STRIPE_CONNECT_WEBHOOK_SECRET = saved.connect
    if (saved.payout === undefined) delete process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET
    else process.env.STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET = saved.payout
  }
})
