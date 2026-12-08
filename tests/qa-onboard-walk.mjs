// Walk Stripe's TEST-MODE Express onboarding to completion
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'

const { accountId } = JSON.parse(readFileSync('tests/.qa-account.json', 'utf8'))
const key = process.env.STRIPE_SECRET_KEY
const linkRes = await fetch('https://api.stripe.com/v2/core/account_links', {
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
const linkJson = await linkRes.json()
if (!linkJson.url) { console.error('no link:', JSON.stringify(linkJson)); process.exit(1) }
const link = linkJson.url
console.log('fresh link minted')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
await page.goto(link, { waitUntil: 'networkidle', timeout: 60_000 }).catch(() => {})
console.log('opened link')

const TEST = {
  'Email address': 'producer-a@resend.dev',
  'Phone number': '+1 (201) 555-0123',
  'First name': 'Quinna',
  'Last name': 'Tester',
  'Date of birth': '01/01/1990',
  'Street address': '123 Test St',
  City: 'Testville',
  'ZIP code': '10001',
  'SSN': '000-00-0000',
  'Social security number': '000-00-0000',
  'Routing number': '110000000',
  'Account number': '000123456789',
}

for (let step = 0; step < 14; step++) {
  await page.waitForTimeout(2500)
  const url = page.url()
  console.log(`--- step ${step} url: ${url.slice(0, 90)}`)
  if (url.includes('prod4me.com')) { console.log('returned to the app — onboarding flow ended'); break }
  await page.screenshot({ path: `tests/e2e/onboard-step-${step}.png`, fullPage: false })

  // click any visible test shortcut
  let clicked = false
  for (const label of ['Use test phone number', 'Use test email address', 'Use test email', 'Use test account', 'Use test value', 'Skip this with a test', 'Fill with test data']) {
    const btn = page.getByRole('button', { name: label }).first()
    if (await btn.isVisible().catch(() => false)) {
      console.log('clicking test shortcut:', label)
      await btn.click({ timeout: 2000 }).catch(err => console.log('click failed', err.message.slice(0, 60)))
      clicked = true
      await page.waitForTimeout(1500)
    }
  }

  // CAPTCHA challenge: test mode offers Skip
  if ((await page.locator('text=Click the animal').count()) || (await page.locator('text=challenge').count())) {
    const skip = page.getByRole('button', { name: 'Skip' }).first()
    if (await skip.isVisible().catch(() => false)) {
      console.log('CAPTCHA detected — clicking Skip')
      await skip.click({ timeout: 2000 }).catch(err => console.log('skip failed:', err.message.slice(0, 60)))
      clicked = true
      await page.waitForTimeout(2000)
    }
  }

  // fill labeled inputs with test values (only empty ones)
  for (const [label, value] of Object.entries(TEST)) {
    const field = page.getByLabel(label, { exact: false }).first()
    if (await field.count().catch(() => 0)) {
      const editable = await field.isEditable().catch(() => false)
      const filled = editable && (await field.inputValue().catch(() => '')) === ''
      if (filled) {
        await field.fill(value).catch(err => console.log(`fill ${label} failed:`, err.message.slice(0, 60)))
        clicked = true
      }
    }
  }

  // progress button
  const proceed = page.getByRole('button', { name: /submit|continue|next|agree|done/i }).first()
  if (await proceed.isVisible().catch(() => false)) {
    console.log('clicking proceed:', (await proceed.textContent())?.trim())
    await proceed.click({ timeout: 3000 }).catch(err => console.log('proceed failed:', err.message.slice(0, 60)))
  } else if (!clicked) {
    console.log('no action found — dumping state')
    const buttons = await page.locator('button').all()
    for (const b of buttons.slice(0, 10)) console.log('button:', (await b.textContent())?.trim().slice(0, 50))
    break
  }
}
await page.screenshot({ path: 'tests/e2e/onboard-final.png', fullPage: true })
console.log('final url:', page.url())
await browser.close()
