import { createRequire } from 'node:module'
const require = createRequire('C:/Users/premi/.web-agent-testers/')
const { chromium } = require('playwright')
const { PrismaClient } = require('C:/Users/premi/PROD4ME/node_modules/@prisma/client')
const prisma = new PrismaClient()
const BASE = 'http://localhost:3101'
let fails = 0
function check(ok, msg, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}${extra ? ` — ${extra}` : ''}`)
  if (!ok) fails++
}
async function login(context, email, password) {
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const r = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!r.ok()) throw new Error('login ' + r.status())
}
const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  const tom = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_TOM_EMAIL } })
  const paul = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_PAUL_EMAIL } })
  const nadia = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_NADIA_EMAIL } })
  const recBeat = await prisma.beat.findFirst({
    where: { title: 'Rec Beat G0K0', producer: { username: 'rec_producer_1' } },
    select: { id: true, title: true },
  })
  const toneB = await prisma.beat.findFirst({ where: { title: 'tone b' }, select: { id: true, visibility: true } })
  if (!tom || !paul || !nadia || !recBeat || !toneB) throw new Error('missing local fixtures')

  // ---- 1. Purchase modal pauses audio and resumes on close ----
  const tctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(tctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const tp = await tctx.newPage()
  await tp.goto('/?user=rec_producer_1')
  await tp.waitForTimeout(2400)
  const paidTile = tp.getByRole('button', { name: `Open ${recBeat.title}` }).first()
  check((await paidTile.count()) > 0, 'paid beat tile exists on producer profile')
  await paidTile.click()
  await tp.waitForTimeout(800)
  const player = tp.getByRole('dialog', { name: 'Beat player' })
  check((await player.count()) === 1, 'visitor beat overlay opens')
  let started = false
  for (let i = 0; i < 40 && !started; i++) {
    started = await tp.evaluate(() => {
      const a = [...document.querySelectorAll('audio')].find(x => !x.paused && x.currentTime > 0.05)
      if (a) {
        window.__testAudio = a
        return true
      }
      return false
    })
    if (!started) await tp.waitForTimeout(100)
  }
  check(started, 'overlay audio actively plays before purchase click')
  const beforeModal = await tp.evaluate(() => ({ t: window.__testAudio.currentTime, muted: window.__testAudio.muted }))
  const buyNow = await tp.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      if (b.innerText.trim() !== 'BUY NOW' || b.disabled) continue
      const r = b.getBoundingClientRect()
      if (r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) {
        b.click()
        return true
      }
    }
    return false
  })
  check(buyNow, 'BUY NOW is available and clicked')
  await tp.waitForTimeout(500)
  const pmodal = tp.getByRole('dialog', { name: 'Purchase options' })
  check((await pmodal.count()) === 1, 'BUY NOW opens Purchase options')
  const whileOpen = await tp.evaluate(() => ({ paused: window.__testAudio.paused, t: window.__testAudio.currentTime }))
  check(whileOpen.paused, 'audio pauses immediately when purchase dialog opens')
  await tp.waitForTimeout(700)
  const whileStillOpen = await tp.evaluate(() => ({ paused: window.__testAudio.paused, t: window.__testAudio.currentTime }))
  check(whileStillOpen.paused && Math.abs(whileStillOpen.t - whileOpen.t) < 0.05, 'audio stays paused while dialog is open', `${whileOpen.t.toFixed(2)} → ${whileStillOpen.t.toFixed(2)}`)
  await pmodal.getByRole('button', { name: 'Close' }).click()
  await tp.waitForTimeout(600)
  const afterClose = await tp.evaluate(() => ({ paused: window.__testAudio.paused, t: window.__testAudio.currentTime, muted: window.__testAudio.muted }))
  check(!afterClose.paused, 'closing purchase dialog resumes audio')
  check(Math.abs(afterClose.t - beforeModal.t) < 1.2, 'audio resumes from same position, not restart', `${beforeModal.t.toFixed(2)} → ${afterClose.t.toFixed(2)}`)
  check(afterClose.muted === beforeModal.muted, 'audio sound/mute state preserved')
  await tctx.close()

  // ---- 2. Artist own profile: My Library + Saved Beats previews ----
  const pctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(pctx, process.env.WAT_PROFILE_PAUL_EMAIL, process.env.WAT_PROFILE_PAUL_PASSWORD)
  const saveRes = await pctx.request.post(`${BASE}/api/events`, { data: { beatId: recBeat.id, type: 'SAVE' } })
  check(saveRes.ok(), 'save a paid beat for artist')
  const pp = await pctx.newPage()
  await pp.goto('/?user=watp_paul')
  await pp.waitForTimeout(2600)
  const profileText = await pp.locator('body').innerText()
  check(profileText.includes('My Library'), 'artist own profile shows My Library')
  check(profileText.includes('Saved Beats'), 'artist own profile shows Saved Beats')
  const savedPreview = pp.getByRole('button', { name: `Preview ${recBeat.title}` }).last()
  check((await savedPreview.count()) > 0, 'saved beat has preview action')
  await savedPreview.click()
  await pp.waitForTimeout(700)
  const savedPlayer = pp.getByRole('dialog', { name: 'Beat player' })
  check((await savedPlayer.count()) === 1 && (await savedPlayer.innerText()).includes(recBeat.title), 'saved beat preview opens over profile with correct beat')
  await savedPlayer.getByRole('button', { name: 'Close preview' }).click()
  await pp.waitForTimeout(500)
  check((await pp.locator('body').innerText()).includes('Saved Beats'), 'closing saved preview returns to artist profile')

  const libTitle = 'Full Length Watermark Test'
  const libPreview = pp.getByRole('button', { name: `Preview ${libTitle}` }).first()
  check((await libPreview.count()) > 0, 'library beat has preview action')
  await libPreview.click()
  await pp.waitForTimeout(700)
  const libPlayer = pp.getByRole('dialog', { name: 'Beat player' })
  const libText = (await libPlayer.count()) ? await libPlayer.innerText() : ''
  check((await libPlayer.count()) === 1 && libText.includes(libTitle), 'library beat preview opens over profile with correct beat')
  check(libText.includes('IN LIBRARY'), 'licensed beat shows owned/IN LIBRARY state in preview')
  check((await pp.getByRole('button', { name: `Download ${libTitle}` }).count()) > 0, 'Download button remains separate on library card')
  await libPlayer.getByRole('button', { name: 'Close preview' }).click()
  await pp.waitForTimeout(400)
  await pctx.request.delete(`${BASE}/api/events`, { data: { beatId: recBeat.id, type: 'SAVE' } })
  await pctx.close()

  // ---- 3. Producer own profile Saved Beats preview ----
  const nctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(nctx, process.env.WAT_PROFILE_NADIA_EMAIL, process.env.WAT_PROFILE_NADIA_PASSWORD)
  await nctx.request.post(`${BASE}/api/events`, { data: { beatId: recBeat.id, type: 'SAVE' } })
  const np = await nctx.newPage()
  await np.goto('/')
  await np.waitForTimeout(900)
  await np.getByRole('button', { name: /^Profile/ }).first().click()
  await np.waitForTimeout(2000)
  const nText = await np.locator('body').innerText()
  check(nText.includes('Saved Beats'), 'producer own profile shows Saved Beats')
  const nsaved = np.getByRole('button', { name: `Preview ${recBeat.title}` }).last()
  if (await nsaved.count()) {
    await nsaved.click()
    await np.waitForTimeout(600)
    check((await np.getByRole('dialog', { name: 'Beat player' }).count()) === 1, 'producer saved beat preview opens overlay')
    await np.keyboard.press('Escape')
    await np.waitForTimeout(300)
  } else check(false, 'producer saved beat preview action exists')
  await nctx.request.delete(`${BASE}/api/events`, { data: { beatId: recBeat.id, type: 'SAVE' } })
  await nctx.close()

  // ---- 4. Licensed private beat access (licensee yes, saved-only visitor no) ----
  const origVis = toneB.visibility
  await prisma.beat.update({ where: { id: toneB.id }, data: { visibility: 'PRIVATE' } })
  try {
    const pctx2 = await browser.newContext({ baseURL: BASE })
    await login(pctx2, process.env.WAT_PROFILE_PAUL_EMAIL, process.env.WAT_PROFILE_PAUL_PASSWORD)
    const paulApi = await pctx2.request.get(`${BASE}/api/beats/by-ids?ids=${toneB.id}`).then(r => r.json())
    await pctx2.close()
    const tctx2 = await browser.newContext({ baseURL: BASE })
    await login(tctx2, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
    const tomApi = await tctx2.request.get(`${BASE}/api/beats/by-ids?ids=${toneB.id}`).then(r => r.json())
    await tctx2.close()
    check(paulApi.beats?.some(b => b.id === toneB.id), 'licensee can resolve private licensed beat for library preview')
    check(!tomApi.beats?.some(b => b.id === toneB.id), 'non-licensee cannot resolve private saved-only beat')
  } finally {
    await prisma.beat.update({ where: { id: toneB.id }, data: { visibility: origVis } })
  }
  await prisma.engagementEvent.deleteMany({
    where: { userId: { in: [paul.id, nadia.id] }, beatId: recBeat.id, type: 'SAVE' },
  })
} finally {
  await browser.close()
  await prisma.$disconnect()
}
console.log('FAILURES', fails)
process.exit(fails ? 1 : 0)
