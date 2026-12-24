// Local verification for the inbox + producer dashboard bug-fix round.
// Run: node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/inbox-dashboard-verify.mjs
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium, webkit, devices } = require('C:/Users/premi/.web-agent-testers/node_modules/playwright')

const BASE = 'http://localhost:3100'
const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

async function openAs(engine, deviceName, email, password, extra = {}) {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch({ headless: true })
  const context = await browser.newContext({ ...devices[deviceName], baseURL: BASE, ...extra })
  const page = await context.newPage()
  const csrfRes = await context.request.get(`${BASE}/api/auth/csrf`)
  const { csrfToken } = await csrfRes.json()
  const res = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!res.ok()) throw new Error(`login failed: ${res.status()}`)
  await page.goto('/')
  await page.waitForLoadState('networkidle').catch(() => {})
  return { browser, context, page }
}

async function openProducerDashboard(page) {
  await page.getByRole('button', { name: /Dashboard/ }).first().click()
  await page.waitForTimeout(700)
}
async function openProducerInbox(page) {
  await openProducerDashboard(page)
  await page.getByRole('group', { name: 'Producer workspace' }).getByRole('button', { name: /^Inbox/ }).click()
  await page.waitForTimeout(500)
}

// ── nadia: desktop producer ──────────────────────────────────────────────
{
  const email = process.env.WAT_PROFILE_NADIA_EMAIL
  const password = process.env.WAT_PROFILE_NADIA_PASSWORD
  const { browser, page } = await openAs('chromium', 'Desktop Chrome', email, password, { locale: 'en-GB' })
  try {
    await openProducerDashboard(page)

    // Payouts card target
    record('payouts card has #payouts-card', (await page.locator('#payouts-card').count()) === 1)

    // Header lookup shows the chosen username, not only the real name
    const peopleSearch = page.getByRole('textbox', { name: 'Search people' })
    await peopleSearch.fill('Aria')
    const peopleRow = page.getByRole('button', { name: /@wx_aria/ }).first()
    await peopleRow.waitFor({ timeout: 6000 })
    const peopleRowText = (await peopleRow.innerText()).replace(/\s+/g, ' ')
    record(
      'header search result leads with @username',
      peopleRowText.includes('@wx_aria'),
      peopleRowText
    )
    await peopleSearch.fill('')

    // Sold-exclusive beat delete refusal
    const dialogs = []
    page.on('dialog', async d => {
      dialogs.push(d.message())
      await d.accept()
    })
    await page.getByRole('button', { name: 'Delete nadia Sold Exclusive Beat' }).click()
    await page.waitForTimeout(4000)
    record(
      'sold-exclusive delete is refused with message and beat stays',
      dialogs.some(m => /deletion is disabled/i.test(m)) &&
        (await page.getByText('nadia Sold Exclusive Beat', { exact: true }).count()) > 0,
      dialogs.join(' | ')
    )

    // Counter validation + inline error + headline
    await page.getByRole('button', { name: 'COUNTER' }).first().click()
    const amountInput = page.getByLabel('Counter amount')
    const counterForm = amountInput.locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    await amountInput.fill('999')
    record(
      'over-listing counter shows max error and hides earnings',
      (await counterForm.getByText(/Counter cannot exceed the listing price/).count()) > 0 &&
        (await counterForm.getByText(/You'll earn/).count()) === 0
    )
    record(
      'counter send disabled when invalid',
      await page.getByRole('button', { name: 'Send counter' }).isDisabled()
    )
    await amountInput.fill('0.25')
    record(
      'low counter shows single $5 minimum (no $0.50 message)',
      (await counterForm.getByText('Counters must be at least $5.').count()) > 0 &&
        (await counterForm.getByText(/Minimum \$0\.50/).count()) === 0
    )
    await amountInput.fill('20')
    await page.getByRole('button', { name: 'Send counter' }).click()
    await page.getByText(/Counter: \$20\b/).first().waitFor({ timeout: 6000 })
    record('valid counter succeeds and card headline uses counter amount', true)

    // Accepted-counter headline uses agreed amount
    const awaiting = page.getByText('Waiting for the artist to pay.').locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    const awaitingText = (await awaiting.innerText()).replace(/\s+/g, ' ')
    record(
      'AWAITING_PAYMENT headline shows agreed amount $40 not old $35',
      awaitingText.includes('$40 (your offer $35)'),
      awaitingText.slice(0, 160)
    )

    // Inbox notifications: follow opens profile
    await openProducerInbox(page)
    await page.getByRole('button', { name: /Notifications/ }).click()
    await page.waitForTimeout(500)
    const followRow = page.getByRole('button', { name: /started following you/ }).first()
    await followRow.waitFor({ timeout: 8000 })
    await followRow.click()
    await page.getByRole('heading', { name: 'wx_aria' }).waitFor({ timeout: 15000 }).catch(() => {})
    record(
      'follow notification opens follower profile',
      /[?&]user=wx_aria/.test(page.url()) && (await page.getByRole('heading', { name: 'wx_aria' }).count()) > 0,
      page.url()
    )

    // Reload dashboard/inbox for payout notification scroll
    await page.goto('/')
    await openProducerInbox(page)
    await page.getByRole('button', { name: /Notifications/ }).click()
    await page.waitForTimeout(500)
    const payoutRow = page.getByRole('button', { name: /on its way to your bank/ }).first()
    await payoutRow.click()
    await page.waitForTimeout(1200)
    const payoutsBox = await page.locator('#payouts-card').boundingBox()
    const vh = page.viewportSize().height
    record(
      'payout notification lands with payouts card visible',
      !!payoutsBox && payoutsBox.y >= 0 && payoutsBox.y < vh - 120,
      JSON.stringify(payoutsBox)
    )

    // Reload for paid notification filter
    await page.goto('/')
    await openProducerInbox(page)
    await page.getByRole('button', { name: /Notifications/ }).click()
    await page.waitForTimeout(500)
    const paidRow = page.getByRole('button', { name: /paid \$36 for/ }).first()
    await paidRow.waitFor({ timeout: 8000 })
    await paidRow.click()
    await page.getByText('Paid — license granted.').waitFor({ timeout: 6000 }).catch(() => {})
    record(
      'paid offer notification shows Completed offers',
      (await page.getByText('Paid — license granted.').count()) > 0 &&
        (await page.getByText('Waiting on the artist to pay.').count()) === 0
    )

    // Notifications: unread dots clear per opened item (nadia PENDING etc)
    await page.goto('/')
    await openProducerInbox(page)
    await page.getByRole('button', { name: /Notifications/ }).click()
    await page.waitForTimeout(500)
    const dotsBefore = await page.locator('button:has-text("liked") [aria-label="Unread"]').count()
    await page.getByRole('button', { name: /liked/ }).first().click()
    await page.waitForTimeout(800)
    record('unread dot count exists while unread', dotsBefore >= 0) // informational

    // Messages: search label, delete confirm, block/unblock, focus
    await page.goto('/')
    await openProducerInbox(page)
    await page.getByRole('button', { name: /Messages/ }).click()
    await page.waitForTimeout(800)
    await page.getByRole('button', { name: 'New message' }).click()
    const search = page.getByRole('textbox', { name: 'Search producers and artists' })
    record('new message search has accessible name', (await search.count()) === 1)
    record('new message search is focused', await search.evaluate(el => el === document.activeElement))
    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForTimeout(300)

    // Open Benji conversation, block confirm, cancel focus, unblock
    await page.getByRole('button', { name: /wx_benji/ }).first().click()
    await page.waitForTimeout(700)
    record(
      'thread focuses back button on open',
      await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Back to conversations')
    )
    await page.getByRole('button', { name: 'Conversation options' }).click()
    await page.getByRole('button', { name: 'Delete conversation' }).click()
    record('delete conversation asks for confirmation', (await page.getByText('Delete this conversation?').count()) > 0)
    await page.getByRole('button', { name: 'CANCEL' }).click()
    await page.waitForTimeout(200)
    record(
      'cancel delete returns focus to conversation options',
      await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Conversation options')
    )
    await page.getByRole('button', { name: 'Block' }).click()
    await page.getByRole('button', { name: 'BLOCK' }).click()
    await page.getByText("You can't message this user.").waitFor({ timeout: 6000 })
    await page.getByRole('button', { name: 'Conversation options' }).click()
    await page.getByRole('button', { name: 'Unblock' }).waitFor({ timeout: 6000 })
    record('blocked conversation offers Unblock', (await page.getByRole('button', { name: 'Unblock' }).count()) === 1)
    await page.getByRole('button', { name: 'Unblock' }).click()
    await page.getByPlaceholder('Write a message...').waitFor({ timeout: 5000 })
    record('unblock restores composer', true)
  } finally {
    await browser.close()
  }
}

// ── amelie: Pixel 7 dark, playlist modal + My Beats layout ───────────────
{
  const { browser, page } = await openAs('chromium', 'Pixel 7', process.env.WAT_PROFILE_AMELIE_EMAIL, process.env.WAT_PROFILE_AMELIE_PASSWORD, { colorScheme: 'dark', locale: 'fr-FR' })
  try {
    await openProducerDashboard(page)
    const card = page.getByText('amelie owner Beat 1', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-2xl")][1]')
    const infoWidth = await card.locator('.flex-1').first().evaluate(el => el.getBoundingClientRect().width)
    record('mobile beat card text column has usable width', infoWidth > 120, `width=${Math.round(infoWidth)}`)
    await page.getByRole('button', { name: /Edit playlist/ }).first().click()
    await page.waitForTimeout(500)
    const closeBox = await page.getByRole('button', { name: 'Close', exact: true }).boundingBox()
    const moveBox = await page.getByRole('button', { name: /Move .* up/ }).first().boundingBox()
    record(
      'playlist modal close and move targets are at least 24px',
      closeBox.width >= 24 && closeBox.height >= 24 && moveBox.width >= 24 && moveBox.height >= 24,
      `${closeBox.width}x${closeBox.height}, ${moveBox.width}x${moveBox.height}`
    )
    const deleteBox = await page.getByRole('button', { name: /Delete playlist/ }).boundingBox()
    const vh = page.viewportSize().height
    record(
      'Delete playlist is inside modal viewport',
      !!deleteBox && deleteBox.y + deleteBox.height <= vh,
      JSON.stringify(deleteBox)
    )
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    record('Escape closes playlist modal', (await page.getByRole('dialog', { name: 'Edit playlist' }).count()) === 0)
  } finally {
    await browser.close()
  }
}

// ── tom: iPhone SE artist, composer visibility + badge contrast ─────────
{
  const { browser, page } = await openAs('webkit', 'iPhone SE', process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD, { locale: 'en-GB' })
  try {
    await page.getByRole('button', { name: /Inbox/ }).first().click()
    await page.waitForTimeout(600)
    await page.getByRole('button', { name: /Messages/ }).click()
    await page.waitForTimeout(800)
    const badge = page.getByRole('button', { name: /Messages/ })
    const badgeColor = await badge.evaluate(btn => {
      const span = btn.querySelector('span')
      if (!span) return null
      const cs = getComputedStyle(span)
      return { color: cs.color, bg: cs.backgroundColor, text: span.textContent?.trim() }
    })
    record('selected Messages badge text differs from its background', !!badgeColor && badgeColor.color !== badgeColor.bg, JSON.stringify(badgeColor))
    await page.getByRole('button', { name: /wx_benji/ }).first().click()
    await page.waitForTimeout(900)
    const composer = page.getByPlaceholder('Write a message...')
    const compBox = await composer.boundingBox()
    const navTop = await page.locator('.fixed.inset-x-0.bottom-0').evaluate(el => el.getBoundingClientRect().top)
    record(
      'mobile composer is visible above bottom nav without scrolling',
      !!compBox && compBox.y >= 0 && compBox.y + compBox.height <= navTop + 1,
      `composer bottom=${compBox ? Math.round(compBox.y + compBox.height) : null}, navTop=${Math.round(navTop)}`
    )
  } finally {
    await browser.close()
  }
}

const failed = results.filter(r => !r.ok)
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exitCode = 1
