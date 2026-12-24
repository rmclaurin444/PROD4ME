// Local verification for playlist cover inheritance + beat/playlist editor round.
// Run: node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/editor-verify.mjs
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require('C:/Users/premi/.web-agent-testers/node_modules/playwright')
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

const BASE = 'http://localhost:3100'
const results = []
function record(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

async function openAs(email, password, extra = {}) {
  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ baseURL: BASE, ...extra })
  const page = await context.newPage()
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const res = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!res.ok()) throw new Error(`login failed ${res.status()}`)
  return { browser, context, page }
}

async function openOwnProfile(page) {
  await page.goto('/')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.waitForTimeout(700)
}

async function coverFor(page, title) {
  return page.evaluate(t => {
    const btn = document.querySelector(`button[aria-label="Open ${t}"]`)
    if (!btn) return null
    const grad = btn.querySelector('[style*="gradient"]')
    const img = btn.querySelector('img')
    return grad ? getComputedStyle(grad).backgroundImage : img ? `img:${img.getAttribute('src')}` : null
  }, title)
}

const NEON = 'rgb(56, 232, 208)'
const EMBER = 'rgb(255, 127, 102)'
const VIOLET = 'rgb(167, 139, 250)'
const MONO = 'rgb(245, 245, 245)'
const ACID = 'rgb(214, 255, 75)'

const nadiaEmail = process.env.WAT_PROFILE_NADIA_EMAIL
const nadiaPass = process.env.WAT_PROFILE_NADIA_PASSWORD

// ── Nadia: owner edits cover, adds beat, changes visibility, edits beat ─────
{
  const { browser, page } = await openAs(nadiaEmail, nadiaPass, { viewport: { width: 1280, height: 900 } })
  try {
    await openOwnProfile(page)
    const freeBefore = await coverFor(page, 'nadia Free Beat')
    const paidBefore = await coverFor(page, 'nadia Paid Beat')
    const draftBefore = await coverFor(page, 'nadia Draft Single')
    record('beat with no art inherits playlist preset cover (neon)', !!freeBefore && freeBefore.includes(NEON), freeBefore)
    record('beat with own preset keeps own cover (ember)', !!paidBefore && paidBefore.includes(EMBER), paidBefore)
    record('standalone beat with no art uses default preset', !!draftBefore && draftBefore.includes(ACID), draftBefore)

    // Playlist editor from Profile: change cover, add beat.
    await page.getByRole('button', { name: 'Playlists', exact: true }).click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Edit playlist nadia Cover Test Pack' }).click()
    let dlg = page.getByRole('dialog', { name: 'Edit playlist' })
    await dlg.getByRole('button', { name: 'Use Violet preset' }).click()
    await dlg.getByRole('button', { name: 'Save details & cover' }).click()
    await dlg.getByText('Playlist details saved.').waitFor({ timeout: 6000 })
    await dlg.getByRole('button', { name: 'Add nadia Draft Single to playlist' }).click()
    await dlg.getByText('Beat added to the playlist.').waitFor({ timeout: 6000 })
    await dlg.getByRole('button', { name: 'Close', exact: true }).click()
    await page.waitForTimeout(700)

    await page.getByRole('button', { name: 'Beats', exact: true }).click()
    await page.waitForTimeout(500)
    const freeAfter = await coverFor(page, 'nadia Free Beat')
    const paidAfter = await coverFor(page, 'nadia Paid Beat')
    const inheritedAfter = await coverFor(page, 'nadia Secret Work')
    const draftAfter = await coverFor(page, 'nadia Draft Single')
    record('changing playlist cover updates inherited beats (violet)', !!freeAfter && freeAfter.includes(VIOLET), freeAfter)
    record('inherited private beat inside public playlist gets violet', !!inheritedAfter && inheritedAfter.includes(VIOLET), inheritedAfter)
    record('beat with own cover stays ember after playlist cover change', !!paidAfter && paidAfter.includes(EMBER), paidAfter)
    record('newly added beat inherits playlist cover (violet)', !!draftAfter && draftAfter.includes(VIOLET), draftAfter)

    // Visitor check while public playlist exists: sees public playlist + only public beats in it.
    const visitor = await openAs(process.env.WAT_PROFILE_PAUL_EMAIL, process.env.WAT_PROFILE_PAUL_PASSWORD, { viewport: { width: 1280, height: 900 } })
    try {
      await visitor.page.goto('/?user=watp_nadia')
      await visitor.page.getByRole('heading', { name: 'watp_nadia' }).waitFor({ timeout: 10000 })
      const visitorBeatLabels = await visitor.page.locator('button[aria-label^="Open "]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))
      record(
        'visitor profile hides private beats and shows public beats',
        visitorBeatLabels.includes('Open nadia Free Beat') &&
          !visitorBeatLabels.includes('Open nadia Secret Work') &&
          !visitorBeatLabels.includes('Open nadia Private Beat'),
        JSON.stringify(visitorBeatLabels)
      )
      record(
        'visitor profile has no edit/delete controls',
        (await visitor.page.locator('button[aria-label^="Edit"], button[aria-label^="Delete"]').count()) === 0
      )
      await visitor.page.getByRole('button', { name: 'Playlists', exact: true }).click()
      await visitor.page.waitForTimeout(400)
      await visitor.page.getByText('nadia Cover Test Pack', { exact: true }).waitFor({ timeout: 5000 })
      record('visitor profile hides private playlist', (await visitor.page.getByText('nadia Private Drafts', { exact: true }).count()) === 0)
      const playlistHeader = visitor.page.getByRole('button', { name: /^nadia Cover Test Pack/ })
      await playlistHeader.click()
      await visitor.page.waitForTimeout(400)
      const visitorPlaylistRows = await playlistHeader
        .locator('xpath=ancestor::div[contains(@class,"rounded-3xl")][1]')
        .innerText()
        .catch(() => '')
      record(
        'public playlist hides private beat from visitor',
        visitorPlaylistRows.includes('nadia Free Beat') &&
          visitorPlaylistRows.includes('nadia Paid Beat') &&
          !visitorPlaylistRows.includes('nadia Secret Work'),
        visitorPlaylistRows.replace(/\s+/g, ' ').slice(0, 220)
      )
    } finally {
      await visitor.browser.close()
    }

    // Make public playlist private; verify owner sees badge, visitor later won't.
    await page.getByRole('button', { name: 'Playlists', exact: true }).click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Edit playlist nadia Cover Test Pack' }).click()
    dlg = page.getByRole('dialog', { name: 'Edit playlist' })
    await dlg.getByRole('button', { name: 'Private', exact: true }).click()
    await dlg.getByRole('button', { name: 'Save details & cover' }).click()
    await dlg.getByText('Playlist details saved.').waitFor({ timeout: 6000 })
    await dlg.getByRole('button', { name: 'Close', exact: true }).click()
    await page.waitForTimeout(600)
    const cardText = await page.getByRole('button', { name: /^nadia Cover Test Pack/ }).innerText()
    record('owner view marks private playlist', /Private/.test(cardText), cardText.replace(/\s+/g, ' ').slice(0, 160))

    // Edit Paid Beat: all metadata/art/visibility + replace audio.
    await page.getByRole('button', { name: 'Beats', exact: true }).click()
    await page.waitForTimeout(300)
    const beforePaid = await prisma.beat.findFirst({ where: { title: 'nadia Paid Beat' } })
    await page.getByRole('button', { name: 'Edit nadia Paid Beat' }).click()
    dlg = page.getByRole('dialog', { name: /Edit beat/ })
    await dlg.getByLabel('Title').fill('Edited Paid Beat')
    await dlg.getByLabel('BPM').fill('128')
    await dlg.getByLabel('Musical key').fill('C minor')
    const tagInput = dlg.locator('input[aria-label="Add a tag"]')
    await tagInput.fill('dark')
    await tagInput.press('Enter')
    await dlg.getByRole('button', { name: 'Private', exact: true }).click()
    await dlg.getByRole('button', { name: 'Use Mono preset' }).click()
    const audioInput = dlg.getByLabel('Choose audio file')
    await audioInput.setInputFiles('C:/Users/premi/PROD4ME/web-agent-testers/fixtures/tone-b.wav')
    await dlg.getByText(/Reading audio/).waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {})
    await dlg.getByRole('button', { name: 'Save beat' }).click()
    await dlg.waitFor({ state: 'detached', timeout: 10000 })
    await page.getByRole('button', { name: 'Edit Edited Paid Beat' }).waitFor({ timeout: 8000 })
    const afterPaid = await prisma.beat.findFirst({ where: { title: 'Edited Paid Beat' }, include: { tags: true } })
    record(
      'beat editor saves title, bpm, key, tag, visibility and preset art',
      afterPaid?.bpm === 128 &&
        afterPaid?.musicalKey === 'C minor' &&
        afterPaid?.visibility === 'PRIVATE' &&
        afterPaid?.artPreset === 'mono' &&
        afterPaid?.tags.some(t => t.name === 'dark'),
      JSON.stringify({ bpm: afterPaid?.bpm, key: afterPaid?.musicalKey, vis: afterPaid?.visibility, preset: afterPaid?.artPreset, tags: afterPaid?.tags.map(t => t.name) })
    )
    record(
      'beat editor replaces audio file',
      !!afterPaid && afterPaid.audioKey !== beforePaid.audioKey && afterPaid.audioKey.includes('audio/'),
      `${beforePaid.audioKey.slice(0, 28)} → ${afterPaid?.audioKey.slice(0, 28)}`
    )
    await page.waitForTimeout(600)
    const editedCover = await coverFor(page, 'Edited Paid Beat')
    record('edited beat shows new mono artwork', !!editedCover && editedCover.includes(MONO), editedCover)
    const editedCard = await page.getByRole('button', { name: 'Open Edited Paid Beat' }).locator('xpath=ancestor::div[contains(@class,"group")]').innerText().catch(() => '')
    record('edited private beat shows Private badge on owner profile', /Private/.test(editedCard), editedCard.replace(/\s+/g, ' ').slice(0, 100))

    // Visitor after private playlist + private paid beat + private playlist update.
    const visitor2 = await openAs(process.env.WAT_PROFILE_PAUL_EMAIL, process.env.WAT_PROFILE_PAUL_PASSWORD, { viewport: { width: 1280, height: 900 } })
    try {
      await visitor2.page.goto('/?user=watp_nadia')
      await visitor2.page.getByRole('heading', { name: 'watp_nadia' }).waitFor({ timeout: 10000 })
      const labels2 = await visitor2.page.locator('button[aria-label^="Open "]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))
      record('visitor no longer sees beat made private', !labels2.includes('Open Edited Paid Beat'), JSON.stringify(labels2))
      const api = await visitor2.page.evaluate(async () => {
        const res = await fetch('/api/users/watp_nadia', { cache: 'no-store' })
        const data = await res.json()
        return { playlists: data.playlists?.map(p => ({ title: p.title, vis: p.visibility })), beats: data.beats?.map(b => ({ title: b.title, vis: b.visibility })) }
      })
      record(
        'public profile API hides all private playlists and beats',
        !api.playlists?.some(p => p.title === 'nadia Cover Test Pack' || p.title === 'nadia Private Drafts') &&
          !api.beats?.some(b => b.vis === 'PRIVATE'),
        JSON.stringify(api)
      )
      const privateId = afterPaid.id
      const res = await visitor2.context.request.get(`${BASE}/api/beats/${privateId}`)
      record('visitor direct API request for private beat returns 404', res.status() === 404, String(res.status()))
      await visitor2.page.goto(`/beats/${privateId}`)
      await visitor2.page.waitForTimeout(700)
      record('visitor direct beat page for private beat is not available', (await visitor2.page.getByText('Edited Paid Beat', { exact: true }).count()) === 0)
    } finally {
      await visitor2.browser.close()
    }
  } finally {
    await browser.close()
  }
}

const failed = results.filter(r => !r.ok)
console.log(`\nSUMMARY ${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exitCode = 1
await prisma.$disconnect()
