// Verifies fixes from the web-agent test round: accessible upload fields,
// playlist card covers, bulk price local refresh, save confirmation, target size.
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/premi/.web-agent-testers/')
const { chromium } = require('playwright')
const BASE = 'http://localhost:3100'
const root = 'C:/Users/premi/PROD4ME'
let pass = 0
let fail = 0
function record(name, ok, detail = '') {
  if (ok) pass++
  else fail++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
async function login(context, email, password) {
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const res = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!res.ok()) throw new Error(`login failed ${res.status()}`)
}
const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await login(context, process.env.WAT_PROFILE_INES_EMAIL, process.env.WAT_PROFILE_INES_PASSWORD)
  await page.goto('/')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: /^Profile/ }).first().click()
  await page.waitForTimeout(600)

  // Playlist card shows preset cover
  await page.getByRole('button', { name: 'Playlists', exact: true }).click()
  await page.waitForTimeout(400)
  const card = page.getByRole('button', { name: /^ines Cover Test Pack/ })
  const cardHtml = await card.locator('xpath=ancestor::div[contains(@class,"rounded-3xl")]').first().innerHTML()
  record(
    'profile playlist card renders preset cover',
    /linear-gradient|data-artwork|<img/i.test(cardHtml),
    cardHtml.slice(0, 120).replace(/\s+/g, ' ')
  )

  // Playlist editor accessible cover picker + save confirmation + bulk price refresh
  await page.getByRole('button', { name: 'Edit playlist ines Cover Test Pack' }).click()
  const dlg = page.getByRole('dialog', { name: 'Edit playlist' })
  const coverInput = dlg.getByLabel('Upload cover artwork')
  record('playlist editor exposes labelled file input', (await coverInput.count()) === 1)
  const removeBtn = dlg.getByRole('button', { name: 'Remove custom cover' })
  const box = await removeBtn.boundingBox()
  record('remove cover target at least 24px tall', !!box && box.height >= 24, box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'hidden')
  await coverInput.setInputFiles(`${root}/web-agent-testers/fixtures/avatar-square.png`)
  await dlg.getByRole('button', { name: 'Save details & cover' }).click()
  await dlg.getByText('Playlist details saved.').waitFor({ timeout: 6000 })
  const statusBox = await dlg.getByText('Playlist details saved.').boundingBox()
  const scrollTop = await dlg.locator('.overflow-y-auto').first().evaluate(el => el.scrollTop)
  record('save confirmation visible near top of modal', !!statusBox && scrollTop < 80, `scrollTop=${scrollTop}`)

  // Bulk price apply updates rows immediately
  await dlg.getByLabel('Playlist bulk non-exclusive price').fill('0')
  await dlg.getByRole('button', { name: 'Apply to all' }).click()
  await dlg.getByText('Prices updated across the playlist.').waitFor({ timeout: 6000 })
  const rowText = (await dlg.innerText()).replace(/\s+/g, ' ')
  record('bulk price apply updates modal rows immediately', /ines Paid Beat[^]*?FREE/.test(rowText) || rowText.includes('FREE · Exclusive $50'), rowText.slice(0, 220))
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()
  await page.waitForTimeout(400)

  // Beat editor accessible artwork + audio pickers and remove target size
  await page.getByRole('button', { name: 'Beats', exact: true }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Edit ines Paid Beat' }).click()
  const bdlg = page.getByRole('dialog', { name: /Edit beat/ })
  record('beat editor exposes artwork file input', (await bdlg.getByLabel('Upload cover artwork').count()) === 1)
  record('beat editor exposes audio file input', (await bdlg.getByLabel('Choose audio file').count()) === 1)
  const rbtn = bdlg.getByRole('button', { name: 'Remove custom artwork' })
  const rbox = await rbtn.boundingBox()
  record('remove artwork target at least 24px tall', !!rbox && rbox.height >= 24, rbox ? `${Math.round(rbox.width)}x${Math.round(rbox.height)}` : 'hidden')
  await bdlg.getByRole('button', { name: 'Cancel' }).click()

  // Bulk upload accessible cover + audio inputs, publish, inherited cover
  await page.getByRole('button', { name: 'Upload beat', exact: true }).click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Bulk upload', exact: true }).click()
  await page.waitForTimeout(500)
  record('bulk upload exposes labelled audio input', (await page.getByLabel(/Upload audio files/).count()) === 1)
  record('bulk upload exposes labelled cover input', (await page.getByLabel('Upload cover artwork').count()) === 1)
  await page.locator('input[placeholder="e.g. November Tape Pack"]').fill('Accessible Cover Pack')
  await page.getByLabel('Upload cover artwork').setInputFiles(`${root}/web-agent-testers/fixtures/avatar-square.png`)
  await page.getByLabel(/Upload audio files/).setInputFiles([
    `${root}/web-agent-testers/fixtures/tone-a.wav`,
    `${root}/web-agent-testers/fixtures/tone-b.wav`,
  ])
  await page.waitForTimeout(1800)
  await page.locator('input[aria-label="Shared price"]').fill('0')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: /Publish playlist/ }).click()
  await page.getByText('Playlist published').waitFor({ timeout: 20000 })
  const data = await page.evaluate(async () => {
    const r = await fetch('/api/users/watp_ines')
    const d = await r.json()
    const pl = d.playlists.find(x => x.title === 'Accessible Cover Pack')
    return pl
      ? {
          artUrl: pl.artUrl,
          beats: pl.beats.map(b => ({ title: b.title, artUrl: b.artUrl, artSource: b.artSource })),
        }
      : null
  })
  record(
    'bulk upload playlist beats inherit uploaded playlist cover',
    !!data && !!data.artUrl && data.beats.length === 2 && data.beats.every(b => b.artUrl === data.artUrl && b.artSource === 'playlist'),
    JSON.stringify(data)
  )

  // Owner grid edit/delete controls are compact icon buttons
  await page.goto('/')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: /^Profile/ }).first().click()
  await page.waitForTimeout(600)
  const editBtn = page.getByRole('button', { name: 'Edit ines Paid Beat' })
  const ebox = await editBtn.boundingBox()
  const text = (await editBtn.innerText()).trim()
  record('owner beat controls compact and labelled', !!ebox && ebox.width <= 32 && text.length === 0, `${ebox ? Math.round(ebox.width) + 'x' + Math.round(ebox.height) : 'none'} text="${text}"`)
} finally {
  await browser.close()
}
console.log(`\nSUMMARY ${pass}/${pass + fail} passed`)
process.exit(fail ? 1 : 0)
