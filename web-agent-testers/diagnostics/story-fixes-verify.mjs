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
const rec = await prisma.beat.findFirst({ where: { title: 'Rec Beat G0K0', visibility: 'PUBLIC' }, select: { id: true, title: true } })
const tom = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_TOM_EMAIL } })
const arjun = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_ARJUN_EMAIL } })
const arjunPrivate = await prisma.beat.findFirst({ where: { producerId: arjun.id, visibility: 'PRIVATE' }, select: { title: true } })
const shareCount = () =>
  prisma.engagementEvent.count({
    where: { userId: tom.id, beatId: rec.id, type: 'SHARE', metadata: { path: ['channel'], equals: 'instagram_story' } },
  })
const browser = await chromium.launch({ headless: true })
try {
  // ---- Feed: unmuted playback paused/resumed on Story modal close + focus restore ----
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  await login(ctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const p = await ctx.newPage()
  await p.goto('/')
  await p.waitForTimeout(1000)
  // Make the active feed audio play unmuted via a real user click on Unmute beat.
  const unmute = p.locator('button[aria-label^="Unmute beat"]').first()
  if (await unmute.count()) await unmute.click()
  await p.waitForTimeout(500)
  const audioBefore = await p.evaluate(() => {
    const a = [...document.querySelectorAll('audio')].find(x => !x.paused)
    if (a) window.__feedA = a
    return a ? { paused: a.paused, muted: a.muted, t: a.currentTime } : null
  })
  check(!!audioBefore && audioBefore.muted === false, 'feed audio plays unmuted before Story modal', JSON.stringify(audioBefore))

  // Open Story modal from active card's Share beat menu
  await p.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      if (!/^Share beat/.test(b.getAttribute('aria-label') || '')) continue
      const r = b.getBoundingClientRect()
      if (r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) {
        b.click()
        return
      }
    }
  })
  await p.waitForTimeout(250)
  await p.getByRole('button', { name: 'Share to Instagram Story' }).click()
  const modal = p.getByRole('dialog', { name: /to Instagram Story/ })
  await modal.waitFor({ timeout: 5000 })
  await modal.locator('video').waitFor({ timeout: 30000 })
  const sliderBox = await modal.getByLabel('Story length in seconds').boundingBox()
  check(!!sliderBox && sliderBox.height >= 24, 'Story length slider target >= 24px tall', JSON.stringify(sliderBox))
  check((await modal.getByRole('button', { name: 'Play story preview' }).count()) === 1, 'accessible Play story preview control present')
  await p.waitForTimeout(300)
  const modalAudioPaused = await p.evaluate(() => window.__feedA?.paused)
  check(modalAudioPaused === true, 'underlying audio paused while Story modal open')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(700)
  check((await modal.count()) === 0, 'Escape closes Story modal')
  const afterClose = await p.evaluate(() => {
    const a = window.__feedA
    const active = document.activeElement
    return {
      paused: a?.paused,
      muted: a?.muted,
      focusLabel: active?.getAttribute('aria-label') || active?.textContent?.trim() || '',
      focusTag: active?.tagName,
    }
  })
  check(afterClose.paused === false, 'underlying audio resumes after Story modal closes', JSON.stringify(afterClose))
  check(afterClose.muted === false, 'underlying audio stays unmuted after close')
  check(/^Share beat/.test(afterClose.focusLabel), 'focus returns to Share beat button after close', JSON.stringify(afterClose))
  await ctx.close()

  // ---- Normal Share menu copy link updates clipboard with public URL and feedback ----
  const cctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  await login(cctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const cp = await cctx.newPage()
  await cp.goto('/')
  await cp.waitForTimeout(1100)
  // Pick active beat id from sessionStorage/feed DOM: use first visible share button then read URL from copy result.
  await cp.evaluate(() => {
    for (const b of document.querySelectorAll('button')) {
      if (!/^Share beat/.test(b.getAttribute('aria-label') || '')) continue
      const r = b.getBoundingClientRect()
      if (r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight) {
        b.click()
        return
      }
    }
  })
  await cp.waitForTimeout(250)
  const menuCopy = cp.getByRole('button', { name: 'Copy link' })
  if (await menuCopy.count()) {
    await menuCopy.click()
    await cp.waitForTimeout(500)
    const clip = await cp.evaluate(() => navigator.clipboard.readText())
    check(/\/beats\/[a-z0-9]+$/.test(clip) && !clip.includes('utm_source'), 'normal Share Copy link copies public /beats/<id>', clip)
    check((await cp.getByText('Link copied!').count()) === 1, 'normal Share Copy link shows visible Link copied! feedback')
  } else {
    console.log('SKIP normal copy link (navigator.share present)')
  }
  await cctx.close()

  // ---- Story modal: repeated Copy link clicks count once; unsupported Share disabled ----
  const mctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 360, height: 780 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  await login(mctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const mp = await mctx.newPage()
  await mp.goto(`/beats/${rec.id}`)
  await mp.waitForTimeout(700)
  await mp.getByRole('button', { name: 'Share to Instagram Story' }).click()
  const mmodal = mp.getByRole('dialog')
  await mmodal.locator('video').waitFor({ timeout: 30000 })
  const beforeCopy = await shareCount()
  const copyBtn = mmodal.getByRole('button', { name: 'Copy link' })
  await copyBtn.click()
  await mp.waitForTimeout(500)
  check((await shareCount()) === beforeCopy + 1, 'Story Copy link records one SHARE event')
  const copiedBtn = mmodal.getByRole('button', { name: 'Link copied' })
  check((await copiedBtn.count()) === 1 && (await copiedBtn.isDisabled()), 'Story Copy link disables after success')
  await copiedBtn.click({ force: true }).catch(() => {})
  await mp.waitForTimeout(400)
  check((await shareCount()) === beforeCopy + 1, 'repeat Copy click while Link copied does not double count')
  const fallbackBtn = mmodal.getByRole('button', { name: 'Use download + link below' })
  check((await fallbackBtn.count()) === 1 && (await fallbackBtn.isDisabled()), 'unsupported browser Share button disabled with fallback label')
  check((await mmodal.getByText(/Direct sharing to apps is not available/).count()) === 1, 'single fallback guidance shown')
  const shareBox = await mmodal.getByRole('button', { name: 'Download MP4' }).boundingBox()
  console.log('mobile download button box', shareBox)
  await mp.screenshot({ path: 'C:/Users/premi/AppData/Local/Temp/opencode/story-mobile-modal-fixed.png' })
  await mctx.close()

  // ---- Error Retry target and message spacing on missing-audio long beat ----
  const ectx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 } })
  await login(ectx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const ep = await ectx.newPage()
  await ep.goto('/beats/cmy1gaio8003rtfwgkm3a5jth')
  await ep.waitForTimeout(700)
  await ep.getByRole('button', { name: 'Share to Instagram Story' }).click()
  const emodal = ep.getByRole('dialog')
  await emodal.getByRole('button', { name: 'Retry' }).waitFor({ timeout: 10000 })
  const retryBox = await emodal.getByRole('button', { name: 'Retry' }).boundingBox()
  check(!!retryBox && retryBox.height >= 24, 'Retry target >= 24px tall', JSON.stringify(retryBox))
  const alertText = await emodal.getByRole('alert').innerText()
  check(/unavailable right now\.\s*\n?\s*Retry/.test(alertText.replace(/\r/g, '')), 'error alert has sentence separation before Retry', alertText)
  await ectx.close()

  // ---- Owner private beat preview hides dead Share button ----
  if (arjunPrivate) {
    const actx = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 } })
    await login(actx, process.env.WAT_PROFILE_ARJUN_EMAIL, process.env.WAT_PROFILE_ARJUN_PASSWORD)
    const ap = await actx.newPage()
    await ap.goto('/')
    await ap.waitForTimeout(1000)
    await ap.getByRole('button', { name: /^Profile/ }).first().click()
    await ap.waitForTimeout(1300)
    const tile = ap.getByRole('button', { name: `Open ${arjunPrivate.title}` })
    if (await tile.count()) {
      await tile.first().click()
      await ap.waitForTimeout(600)
      check((await ap.getByRole('dialog', { name: 'Beat preview' }).count()) === 1, 'private owner preview opens')
      check((await ap.getByRole('button', { name: /^Share beat/ }).count()) === 0, 'own private preview hides dead Share button')
    } else check(false, 'arjun private beat tile found')
    await actx.close()
  }
} finally {
  await browser.close()
  await prisma.$disconnect()
}
console.log('FAILURES', fails)
process.exit(fails ? 1 : 0)
