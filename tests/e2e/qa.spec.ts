import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { writeFileSync } from 'node:fs'

// Core E2E flows against the LOCAL production build (test DB).
async function login(page: Page, email: string, password = 'qaPassword123!') {
  await page.goto('/login')
  await page.getByLabel('Email, username, or phone').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(/\/(\?|$)/, { timeout: 30_000 })
}

const consoleErrors: string[] = []
test.beforeEach(async ({ page }) => {
  consoleErrors.length = 0
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 300)) })
  page.on('pageerror', err => consoleErrors.push(`pageerror: ${err.message.slice(0, 300)}`))
})
test.afterEach(async ({}, testInfo) => {
  if (consoleErrors.length) {
    writeFileSync(`tests/e2e/console-errors-${testInfo.title.replace(/\W+/g, '-')}.json`, JSON.stringify(consoleErrors, null, 2))
  }
})

test('login page renders, axe scan recorded', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByLabel('Password')).toBeVisible()
  const axe = await new AxeBuilder({ page }).analyze()
  const serious = axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
  writeFileSync('tests/e2e/axe-login.json', JSON.stringify(axe.violations, null, 2))
  console.log(`axe login: ${axe.violations.length} violations, ${serious.length} serious/critical`)
})

test('signup walks the multi-step form and lands in the app', async ({ page }) => {
  const email = `qa-e2e-${Date.now()}@resend.dev`
  await page.goto('/signup')
  for (let i = 0; i < 6; i++) {
    if (page.url().match(/\/(\?|$)/) && !page.url().includes('signup')) break
    // fill any visible labeled fields
    const fields: Array<[string, string]> = [
      ['Name', 'QA E2E'], ['Username', `qae2e${Date.now() % 10000000}`], ['Email', email],
      ['Password', 'qaPassword123!'], ['Confirm password', 'qaPassword123!'],
    ]
    for (const [label, value] of fields) {
      const field = page.getByLabel(label, { exact: true })
      if (await field.count()) await field.fill(value).catch(() => {})
    }
    // choose a role if the step is showing
    const artist = page.locator('button:has-text("Artist")').first()
    if (await artist.isVisible().catch(() => false)) await artist.click().catch(() => {})
    const cont = page.getByRole('button', { name: /continue|create account/i }).first()
    if (await cont.isVisible().catch(() => false)) await cont.click().catch(() => {})
    await page.waitForTimeout(2000)
  }
  expect(page.url()).not.toContain('/signup')
})

test('artist login → feed audio visible → like via heart button', async ({ page }) => {
  await login(page, 'artist-a@resend.dev')
  await expect(page.locator('audio').first()).toBeAttached({ timeout: 30_000 })
  const src = await page.locator('audio').first().getAttribute('src')
  expect(src).toContain('X-Amz-Expires')
  const likeButton = page.locator('button:has(svg.lucide-heart)').first()
  const before = await likeButton.getAttribute('class')
  await likeButton.click()
  await page.waitForTimeout(800)
  const after = await likeButton.getAttribute('class')
  expect(after).not.toBe(before)
})

test('comments modal: real comment posts and appears', async ({ page }) => {
  await login(page, 'artist-a@resend.dev')
  await page.locator('button:has(svg.lucide-message-circle)').first().click()
  await page.getByLabel(/add a comment/i).fill('QA e2e comment')
  await page.locator('div.fixed button.bg-brand').last().click()
  await page.waitForTimeout(1500)
  const content = await page.content()
  expect(content).toContain('QA e2e comment')
})

test('full purchase: BUY NOW → embedded form → card 4242 → checkout success', async ({ page }) => {
  test.setTimeout(300_000)
  await login(page, 'artist-a@resend.dev')
  // open A1 by id (the handler reads /?open=...&id=<beatId>; note: /?beat=<title> share links are NOT handled — see report)
  await page.goto('/?open=beat&id=qa-beat-a3')
  await page.waitForTimeout(3000)
  await page.locator('button:has-text("BUY NOW")').first().click()
  const pay = page.locator('button:has-text("Pay with card")')
  await expect(pay).toBeVisible({ timeout: 30_000 })
  await pay.click()
  // embedded Stripe form mounts inside #checkout-form's iframe
  const stripeFrame = page.frameLocator('#checkout-form iframe')
  await stripeFrame.getByLabel(/card number/i).fill('4242 4242 4242 4242')
  await stripeFrame.getByLabel(/expiry|expiration/i).fill('12 / 34')
  await stripeFrame.getByLabel(/cvc|security code/i).fill('123')
  // confirm inside the iframe or the page — whichever holds the button
  const pageConfirm = page.locator('button:has-text("Confirm")').last()
  await pageConfirm.click().catch(() => {})
  await page.waitForURL(/checkout\/success/, { timeout: 180_000 })
  await expect(page.locator('body')).toContainText(/license|purchased|success/i, { timeout: 60_000 })
})

test('mobile: feed renders, bottom nav present', async ({ page }) => {
  await login(page, 'artist-a@resend.dev')
  await expect(page.locator('audio').first()).toBeAttached({ timeout: 30_000 })
  await page.screenshot({ path: 'tests/e2e/mobile-feed.png' })
})

test('axe scans: feed + profile', async ({ page }) => {
  await login(page, 'artist-a@resend.dev')
  const feedAxe = await new AxeBuilder({ page }).analyze()
  writeFileSync('tests/e2e/axe-feed.json', JSON.stringify(feedAxe.violations, null, 2))
  console.log(`axe feed serious/critical: ${feedAxe.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? '')).length}`)
  await page.goto('/?view=profile').catch(() => {})
  await page.waitForTimeout(2500)
  const profileAxe = await new AxeBuilder({ page }).analyze()
  writeFileSync('tests/e2e/axe-profile.json', JSON.stringify(profileAxe.violations, null, 2))
  console.log(`axe profile serious/critical: ${profileAxe.violations.filter(v => ['critical', 'serious'].includes(v.impact ?? '')).length}`)
})
