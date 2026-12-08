// Create a fresh onboarding link, open it, screenshot step 1
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'

const { accountId } = JSON.parse(readFileSync('tests/.qa-account.json', 'utf8'))
const key = process.env.STRIPE_SECRET_KEY
const res = await fetch('https://api.stripe.com/v2/core/account_links', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Stripe-Version': '2026-11-18.endive' },
  body: JSON.stringify({
    account: accountId,
    use_case: {
      type: 'account_onboarding',
      account_onboarding: {
        refresh_url: 'https://prod4me.com/qa-refresh',
        return_url: 'https://prod4me.com/qa-return',
        collection_options: { fields: 'eventually_due' },
      },
    },
  }),
})
const link = await res.json()
if (!link.url) { console.error('no link:', JSON.stringify(link)); process.exit(1) }
writeFileSync('tests/.qa-onboard-link.txt', link.url)
console.log('fresh link created')

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
await page.goto(link.url, { waitUntil: 'networkidle', timeout: 60_000 }).catch(() => {})
await page.waitForTimeout(4000)
console.log('URL:', page.url())
await page.screenshot({ path: 'tests/e2e/onboard-step1.png', fullPage: true })
for (const b of (await page.locator('button').all()).slice(0, 12)) {
  const text = (await b.textContent())?.trim().slice(0, 60)
  if (text) console.log('button:', text)
}
const inputs = await page.locator('input').all()
console.log('inputs:', inputs.length)
await browser.close()
