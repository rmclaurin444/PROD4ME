// Local-only UI verification for stream rules on clean committed branch.
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/premi/.web-agent-testers/')
const { chromium } = require('playwright')
const { PrismaClient } = createRequire(import.meta.url)('@prisma/client')
const prisma = new PrismaClient()
const dbHost = new URL(process.env.DATABASE_URL || '').hostname
if (!['localhost', '127.0.0.1', '::1'].includes(dbHost)) throw new Error('Refusing non-local DB: ' + dbHost)
const BASE = process.env.BASE_URL || 'http://localhost:3101'

async function login(context, email, password) {
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const res = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!res.ok()) throw new Error(`login failed ${res.status()}`)
}

function assert(cond, msg) {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}

const tom = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_TOM_EMAIL } })
if (!tom) throw new Error('missing tom')
const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  // ---- 1. Active playback increments streams once; reload restores fresh counters in scrambled order ----
  const ctx1 = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(ctx1, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const page = await ctx1.newPage()
  let firstFeed = null
  page.on('response', async res => {
    if (firstFeed) return
    try {
      const u = new URL(res.url())
      if (u.pathname === '/api/feed' && res.status() === 200) firstFeed = await res.json()
    } catch {}
  })
  page.on('response', async res => {
    try {
      const u = new URL(res.url())
      if (u.pathname === '/api/beats/counters') console.log('COUNTERS', res.status(), (await res.text()).slice(0, 180))
    } catch {}
  })
  await page.goto('/')
  for (let i = 0; i < 80 && !firstFeed; i++) await page.waitForTimeout(100)
  assert(!!firstFeed && firstFeed.beats.length > 0, `feed loaded (${firstFeed?.beats.length} beats)`)
  const active = firstFeed.beats[0]
  await prisma.engagementEvent.deleteMany({ where: { userId: tom.id, beatId: active.id, type: 'STREAM' } })
  const before = await prisma.beat.findUnique({ where: { id: active.id }, select: { streams: true } })
  const beforeEventCount = await prisma.engagementEvent.count({ where: { userId: tom.id, beatId: active.id, type: 'STREAM' } })

  // Wait until the audio actually plays (fallback muted autoplay is fine).
  let playing = false
  for (let i = 0; i < 50 && !playing; i++) {
    playing = await page.evaluate(() => {
      const audios = [...document.querySelectorAll('audio')]
      return audios.some(a => !a.paused && a.readyState >= 2 && a.currentTime > 0)
    })
    if (!playing) await page.waitForTimeout(100)
  }
  assert(playing, 'feed audio actively plays')
  await page.waitForTimeout(4200)
  const afterBeat = await prisma.beat.findUnique({ where: { id: active.id }, select: { streams: true } })
  const afterEventCount = await prisma.engagementEvent.count({ where: { userId: tom.id, beatId: active.id, type: 'STREAM' } })
  assert(afterBeat.streams === before.streams + 1, `streams increments exactly once (${before.streams} -> ${afterBeat.streams})`)
  assert(afterEventCount === beforeEventCount + 1, `one new STREAM event stored (${beforeEventCount} -> ${afterEventCount})`)

  const storageBefore = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k => k.startsWith('prod4me-feed:'))
    return key ? JSON.parse(sessionStorage.getItem(key)) : null
  })
  const orderBefore = storageBefore?.beats?.map(b => b.id).join(',')
  await page.reload()
  await page.waitForTimeout(1800)
  const storageAfter = await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(k => k.startsWith('prod4me-feed:'))
    return key ? JSON.parse(sessionStorage.getItem(key)) : null
  })
  const restoredBeat = storageAfter?.beats?.find(b => b.id === active.id)
  const orderAfter = storageAfter?.beats?.map(b => b.id).join(',')
  assert(restoredBeat?.streams === afterBeat.streams, `reload resyncs stream count (${before.streams} -> ${restoredBeat?.streams})`)
  assert(orderBefore !== orderAfter, 'reload restores scrambled beat order')
  await ctx1.close()

  // ---- 2. Paused audio never counts as a stream ----
  const ctx2 = await browser.newContext({ baseURL: BASE, viewport: { width: 1280, height: 900 } })
  await login(ctx2, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const page2 = await ctx2.newPage()
  await page2.goto('/')
  await page2.waitForTimeout(900)
  await prisma.engagementEvent.deleteMany({ where: { userId: tom.id, type: 'STREAM', createdAt: { gte: new Date(Date.now() - 11 * 60 * 1000) } } })
  const nextBeatId = await page2.evaluate(() => {
    // pause the active audio immediately and keep it paused
    const audio = [...document.querySelectorAll('audio')].find(a => a.offsetParent !== null) || document.querySelector('audio')
    if (audio) {
      audio.muted = true
      audio.pause()
    }
    const key = Object.keys(sessionStorage).find(k => k.startsWith('prod4me-feed:'))
    return key ? JSON.parse(sessionStorage.getItem(key))?.beats?.[0]?.id : null
  })
  const probeId = nextBeatId || firstFeed.beats[1].id
  await page2.evaluate(() => {
    for (const a of document.querySelectorAll('audio')) a.pause()
  })
  await page2.waitForTimeout(4200)
  const eventsAfter = await prisma.engagementEvent.count({ where: { userId: tom.id, beatId: probeId, type: 'STREAM' } })
  assert(eventsAfter === 0, `paused audio creates no stream (beat ${probeId.slice(0, 8)}; ${eventsAfter} events)`)
  await ctx2.close()

  // ---- 3. Signed-in /explore redirects to main feed ----
  const ctx3 = await browser.newContext({ baseURL: BASE })
  await login(ctx3, process.env.WAT_PROFILE_TOM_EMAIL, process.env.WAT_PROFILE_TOM_PASSWORD)
  const page3 = await ctx3.newPage()
  await page3.goto('/explore')
  await page3.waitForTimeout(600)
  assert(new URL(page3.url()).pathname === '/', `signed-in /explore redirects home (${page3.url()})`)
  await ctx3.close()
} finally {
  await browser.close()
  await prisma.$disconnect()
}
