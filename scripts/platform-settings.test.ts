/**
 * Prompt 19 tests: platform fee settings and the minimum paid price.
 * Run:
 *   node --env-file=.env --test scripts/platform-settings.test.ts
 *
 * Database-backed (self-cleaning fixtures delete the settings rows they
 * create) — no Stripe involved.
 *
 * Coverage:
 *   1) parsing: fee bps 0–3000, minimum price $0.50–$600
 *   2) reads: missing rows fall back (env-derived fee, $5 minimum)
 *   3) saves: values round-trip, updatedAt/updatedBy recorded, cache
 *      invalidated (a saved value is visible immediately)
 *   4) corrupt stored values fall back instead of breaking reads
 *   5) minimum-price messages
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const settings = await import('../lib/platform-settings.ts')

const KEYS = [settings.FEE_BPS_KEY, settings.MIN_PAID_PRICE_KEY]

async function purge() {
  await prisma.platformSetting.deleteMany({ where: { key: { in: KEYS } } })
}

const { prisma } = await import('../lib/prisma.ts')
await purge()
after(purge)

test('1) parseFeeBps / parseMinPaidPriceCents ranges', () => {
  assert.equal(settings.parseFeeBps(0), 0)
  assert.equal(settings.parseFeeBps(1200), 1200)
  assert.equal(settings.parseFeeBps(3000), 3000)
  assert.equal(settings.parseFeeBps('1200'), 1200)
  assert.equal(settings.parseFeeBps(3001), null)
  assert.equal(settings.parseFeeBps(-1), null)
  assert.equal(settings.parseFeeBps(12.5), null)
  assert.equal(settings.parseFeeBps('ten'), null)
  assert.equal(settings.parseFeeBps(undefined), null)

  assert.equal(settings.parseMinPaidPriceCents(500), 500)
  assert.equal(settings.parseMinPaidPriceCents(50), 50)
  assert.equal(settings.parseMinPaidPriceCents(60000), 60000)
  assert.equal(settings.parseMinPaidPriceCents(49), null)
  assert.equal(settings.parseMinPaidPriceCents(60001), null)
  assert.equal(settings.parseMinPaidPriceCents(5.5), null)
  assert.equal(settings.parseMinPaidPriceCents('free'), null)
})

test('2) missing rows fall back to env-derived fee and $5', async () => {
  settings.invalidateSettingsCache()
  const read = await settings.getPlatformSettings()
  assert.equal(read.feeBps, settings.DEFAULT_FEE_BPS) // 12% default
  assert.equal(read.minPaidPriceCents, 500)

  // the env var (percent) wins over the built-in default when no row exists
  const saved = process.env.PLATFORM_FEE_PERCENT
  process.env.PLATFORM_FEE_PERCENT = '20'
  settings.invalidateSettingsCache()
  assert.equal((await settings.getPlatformSettings()).feeBps, 2000)
  if (saved === undefined) delete process.env.PLATFORM_FEE_PERCENT
  else process.env.PLATFORM_FEE_PERCENT = saved
  settings.invalidateSettingsCache()
})

test('3) saved settings round-trip and defeat the cache', async () => {
  settings.invalidateSettingsCache()
  const saved = await settings.savePlatformSettings({ feeBps: 1500, minPaidPriceCents: 800 }, 'admin@test.com')
  assert.equal(saved.feeBps, 1500)
  assert.equal(saved.minPaidPriceCents, 800)
  assert.equal(saved.updatedBy, 'admin@test.com')
  assert.ok(saved.updatedAt instanceof Date)
  assert.ok(saved.feeBpsIsExplicit && saved.minPaidPriceIsExplicit)

  // the 60s cache must not serve stale values after a save
  const read = await settings.getPlatformSettings()
  assert.equal(read.feeBps, 1500)
  assert.equal(read.minPaidPriceCents, 800)

  const withMeta = await settings.getPlatformSettingsWithMeta()
  assert.equal(withMeta.feeBps, 1500)
  assert.equal(withMeta.updatedBy, 'admin@test.com')

  // partial save: only one key changes, the other keeps its row
  const again = await settings.savePlatformSettings({ feeBps: 900 }, 'admin2@test.com')
  assert.equal(again.feeBps, 900)
  assert.equal(again.minPaidPriceCents, 800)
  assert.equal(again.updatedBy, 'admin2@test.com')
})

test('4) corrupt stored values fall back instead of breaking reads', async () => {
  const payouts = await import('../lib/payouts.ts')
  await prisma.platformSetting.upsert({
    where: { key: settings.FEE_BPS_KEY },
    create: { key: settings.FEE_BPS_KEY, value: 'not-a-number', updatedBy: null },
    update: { value: 'not-a-number' },
  })
  await prisma.platformSetting.upsert({
    where: { key: settings.MIN_PAID_PRICE_KEY },
    create: { key: settings.MIN_PAID_PRICE_KEY, value: '99999999', updatedBy: null },
    update: { value: '99999999' },
  })
  settings.invalidateSettingsCache()
  const read = await settings.getPlatformSettings()
  // corrupt fee → env/default fallback; corrupt minimum → $5 default
  assert.equal(read.feeBps, payouts.parsePlatformFeePercent(process.env.PLATFORM_FEE_PERCENT)! * 100)
  assert.equal(read.minPaidPriceCents, 500)
})

test('5) minimum-price messages', () => {
  assert.equal(settings.paidPriceTooLowError(500), 'Paid beats start at $5.')
  assert.equal(settings.paidPriceTooLowError(250), 'Paid beats start at $2.50.')
  assert.equal(settings.meetsMinPaidPrice(500, 500), true)
  assert.equal(settings.meetsMinPaidPrice(499, 500), false)
  assert.equal(settings.offerTooLowError(500), 'Offers must be at least $5.')
  assert.equal(settings.counterTooLowError(500), 'Counters must be at least $5.')
})
