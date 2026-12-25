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
const tom = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_TOM_EMAIL } })
const beat = await prisma.beat.findFirst({
  where: { title: 'Rec Beat G0K0', visibility: 'PUBLIC' },
  select: { id: true, title: true, durationSec: true },
})
if (!tom || !beat) throw new Error('fixtures missing')
const shareCount = () =>
  prisma.engagementEvent.count({
    where: { userId: tom.id, beatId: beat.id, type: 'SHARE', metadata: { path: ['channel'], equals: 'instagram_story' } },
  })

const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] })
  await login(ctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    window.__shared = []
    navigator.canShare = () => true
    navigator.share = async data => {
      window.__shared.push({
        title: data.title,
        files: (data.files || []).map(f => ({ name: f.name, type: f.type, size: f.size })),
      })
    }
  })
  const before = await shareCount()
  const storyRequests = []
  page.on('response', async res => {
    try {
      const u = new URL(res.url())
      if (u.pathname.endsWith('/story')) storyRequests.push({ status: res.status(), len: res.headers()['content-length'], dur: res.headers()['x-story-duration'], cached: res.headers()['x-story-cached'] })
    } catch {}
  })

  // Detail page Story share entry point
  await page.goto(`/beats/${beat.id}`)
  await page.waitForTimeout(900)
  const detailBtn = page.getByRole('button', { name: 'Share to Instagram Story' })
  check((await detailBtn.count()) === 1, 'logged-in beat detail page has Story share button')
  await detailBtn.click()
  const modal = page.getByRole('dialog', { name: new RegExp(`Share ${beat.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} to Instagram Story`) })
  await modal.waitFor({ timeout: 5000 })
  check((await modal.count()) === 1, 'Story share modal opens from detail page')
  const range = modal.getByLabel('Story length in seconds')
  check((await range.getAttribute('max')) === '6', 'duration slider max matches beat length', await range.getAttribute('max'))
  check((await range.getAttribute('value')) === '6', 'duration slider defaults to full allowed beat')
  await modal.locator('video').waitFor({ timeout: 30000 })
  const videoInfo = await modal.locator('video').evaluate(v => ({
    loop: v.loop,
    controls: v.hasAttribute('controls'),
    src: v.currentSrc || v.src,
    duration: v.duration,
    muted: v.muted,
  }))
  check(videoInfo.src.startsWith('blob:'), 'preview uses fetched MP4 blob')
  check(videoInfo.loop === false, 'preview does not loop')
  check(videoInfo.controls === false, 'native tiny controls removed')
  const playPrev = modal.getByRole('button', { name: 'Play story preview' })
  check((await playPrev.count()) === 1, 'accessible Play preview button exists')
  await playPrev.click()
  await page.waitForTimeout(300)
  check((await modal.getByRole('button', { name: 'Pause story preview' }).count()) === 1, 'preview play toggles to Pause preview')
  check(Math.abs(videoInfo.duration - 6) < 0.4, 'preview duration equals selected 6s', String(videoInfo.duration))
  check(storyRequests.some(r => r.status === 200 && r.dur === '6'), 'story API returned selected duration', JSON.stringify(storyRequests))

  // Select a shorter duration: 3 seconds
  await range.evaluate(el => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, '3')
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.waitForTimeout(150)
  await modal.locator('video').waitFor({ timeout: 30000 })
  await page.waitForTimeout(300)
  const v3 = await modal.locator('video').evaluate(v => ({ duration: v.duration, loop: v.loop }))
  check(Math.abs(v3.duration - 3) < 0.4 && !v3.loop, 'user can shorten Story clip; video is 3s and not looping', JSON.stringify(v3))
  check(await modal.getByText('3 seconds').count() > 0, 'selected duration label updates')

  // Web Share path and once-per-modal billing of SHARE event
  await modal.getByRole('button', { name: 'Share to Instagram Story' }).click()
  await page.waitForTimeout(500)
  const shared = await page.evaluate(() => window.__shared)
  check(shared.length === 1 && shared[0].files.length === 1, 'Share opens OS share with one MP4 file', JSON.stringify(shared))
  check(shared[0]?.files[0]?.type === 'video/mp4' && shared[0].files[0].size > 50000, 'shared file is MP4 video')
  check(/story-3s\.mp4$/.test(shared[0]?.files[0]?.name || ''), 'shared filename matches duration')
  await page.waitForTimeout(1400)
  check((await shareCount()) === before + 1, 'share success records one SHARE event with instagram_story channel')
  await modal.getByRole('button', { name: 'Copy link' }).click()
  await page.waitForTimeout(400)
  check((await modal.getByRole('button', { name: 'Link copied' }).count()) === 1, 'Copy link shows copied confirmation')
  check((await shareCount()) === before + 1, 'Copy link after sharing in same modal does not double-count SHARE')
  const linkText = await modal.locator('p.break-all').innerText()
  check(linkText === `${BASE}/beats/${beat.id}?utm_source=instagram&utm_medium=story`, 'Story link uses public beat URL + UTM', linkText)
  await modal.getByRole('button', { name: 'Close story share' }).click()
  await page.waitForTimeout(300)
  check((await modal.count()) === 0, 'Story modal closes')
  await ctx.close()

  // Fallback browser without navigator.share: download visible, copy link works/record count once
  const fctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
  await login(fctx, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const fp = await fctx.newPage()
  const fbRequests = []
  fp.on('response', res => {
    if (new URL(res.url()).pathname.endsWith('/story')) fbRequests.push(res.status())
  })
  await fp.goto(`/beats/${beat.id}`)
  await fp.waitForTimeout(800)
  await fp.getByRole('button', { name: 'Share to Instagram Story' }).click()
  const fmodal = fp.getByRole('dialog')
  await fmodal.locator('video').waitFor({ timeout: 30000 })
  check((await fmodal.getByText(/Direct sharing to apps is not available/).count()) === 1, 'desktop unsupported browser shows download/copy fallback note')
  const beforeFb = await shareCount()
  const dlPromise = fp.waitForEvent('download', { timeout: 5000 }).catch(() => null)
  await fmodal.getByRole('button', { name: 'Download MP4' }).click()
  const dl = await dlPromise
  check(!!dl && /story-6s\.mp4$/.test(dl.suggestedFilename()), 'Download MP4 downloads the selected video file', dl?.suggestedFilename())
  await fp.waitForTimeout(300)
  check((await shareCount()) === beforeFb, 'Download alone does not count as a share')
  const fallbackShare = fmodal.getByRole('button', { name: 'Use download + link below' })
  check((await fallbackShare.count()) === 1 && (await fallbackShare.isDisabled()), 'unsupported direct-share button is disabled with fallback label')
  await fmodal.getByRole('button', { name: 'Copy link' }).click()
  await fp.waitForTimeout(400)
  check((await shareCount()) === beforeFb + 1, 'fallback Copy link records one SHARE event')
  await fctx.close()

  // Guest public page: no Story share button; private beat route blocked
  const gctx = await browser.newContext({ baseURL: BASE })
  const gp = await gctx.newPage()
  await gp.goto(`/beats/${beat.id}`)
  await gp.waitForTimeout(500)
  check((await gp.getByRole('button', { name: 'Share to Instagram Story' }).count()) === 0, 'guest beat page has no Story share entry')
  await gctx.close()
} finally {
  await browser.close()
  await prisma.$disconnect()
}
console.log('FAILURES', fails)
process.exit(fails ? 1 : 0)
