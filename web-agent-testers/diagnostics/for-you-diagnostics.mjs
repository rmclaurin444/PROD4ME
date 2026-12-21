// Phase 1 diagnosis harness for the For You feed.
// Drives real Playwright Chromium contexts, records /api/events network
// requests in the browser, and compares them with EngagementEvent rows in the
// local Postgres database. Read-only w.r.t. app code and schema; only manages
// its own diag-* test accounts/events in the local database.

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('C:/Users/premi/.web-agent-testers/node_modules/playwright')
const bcrypt = require('bcryptjs')
const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()
const BASE = 'http://localhost:3100'
const PASSWORD = 'password123'
const OUT = path.join(process.cwd(), 'web-agent-testers', 'diagnostics', 'results.json')
const results = { startedAt: new Date().toISOString(), base: BASE, sections: {} }
try { if (fs.existsSync(OUT)) results.sections = JSON.parse(fs.readFileSync(OUT, 'utf8')).sections ?? {} } catch {}

const sleep = ms => new Promise(r => setTimeout(r, ms))
const log = (...a) => console.log(...a)

async function waitFor(fn, timeout = 5000, interval = 50) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await sleep(interval)
  }
  return null
}

function instrument(page, label = '') {
  const st = {
    label,
    eventsRequests: [],
    eventsResponses: [],
    feedRequests: [],
    feedResponses: [],
    followRequests: [],
    followResponses: [],
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
  }
  const reqStart = new Map()
  page.on('request', req => {
    let u
    try { u = new URL(req.url()) } catch { return }
    const now = Date.now()
    if (u.pathname === '/api/events') {
      let body = null
      try { body = req.postDataJSON() } catch { body = req.postData() }
      const rec = { at: now, method: req.method(), body, url: u.pathname + u.search }
      st.eventsRequests.push(rec)
      reqStart.set(req, now)
    } else if (u.pathname === '/api/feed' && req.method() === 'GET') {
      const rec = { at: now, url: req.url(), request: req }
      st.feedRequests.push(rec)
      reqStart.set(req, now)
    } else if (u.pathname.startsWith('/api/follows')) {
      const rec = { at: now, method: req.method(), url: u.pathname }
      st.followRequests.push(rec)
      reqStart.set(req, now)
    }
  })
  page.on('response', res => {
    let u
    try { u = new URL(res.url()) } catch { return }
    const now = Date.now()
    const req = res.request()
    if (u.pathname === '/api/events') {
      let body = null
      try { body = req.postDataJSON() } catch { body = req.postData() }
      st.eventsResponses.push({
        at: now,
        durationMs: reqStart.has(req) ? now - reqStart.get(req) : null,
        status: res.status(),
        method: req.method(),
        body,
      })
    } else if (u.pathname === '/api/feed' && req.method() === 'GET') {
      const rec = {
        at: now,
        requestAt: reqStart.get(req) ?? null,
        durationMs: reqStart.has(req) ? now - reqStart.get(req) : null,
        status: res.status(),
        url: res.url(),
        json: null,
      }
      rec._promise = res.json().then(j => { rec.json = j; return j }).catch(() => null)
      st.feedResponses.push(rec)
    } else if (u.pathname.startsWith('/api/follows')) {
      st.followResponses.push({ at: now, status: res.status(), method: req.method(), url: u.pathname })
    }
  })
  page.on('console', msg => {
    if (msg.type() === 'error') st.consoleErrors.push(msg.text())
  })
  page.on('pageerror', err => st.pageErrors.push(String(err)))
  page.on('requestfailed', req => {
    st.requestFailures.push({ url: req.url(), failure: req.failure()?.errorText ?? 'failed' })
  })
  return st
}

async function settleFeedResponses(st) {
  for (const r of st.feedResponses) if (r._promise && r.json === null) await r._promise
}

async function nextFeedResponse(st, fromIndex, timeout = 10000) {
  const rec = await waitFor(async () => {
    if (st.feedResponses.length <= fromIndex) return null
    const r = st.feedResponses[st.feedResponses.length - 1]
    if (r._promise) await r._promise
    return r
  }, timeout, 40)
  if (!rec) throw new Error(`timed out waiting for /api/feed response (${st.label})`)
  return rec
}

async function waitEventRequest(st, pred, timeout = 4000) {
  return waitFor(() => st.eventsRequests.find(pred), timeout, 40)
}

async function newPage(browser, label) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  const st = instrument(page, label)
  return { context, page, st }
}

async function login(page, st, email, password = PASSWORD) {
  const before = st.feedResponses.length
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(350)
  let ok = false
  for (let attempt = 0; attempt < 3 && !ok; attempt++) {
    await page.getByLabel('Email, username, or phone').fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    ok = Boolean(await waitFor(() => {
      try { return new URL(page.url()).pathname === '/' } catch { return false }
    }, 7000, 100))
    if (!ok) await page.waitForTimeout(400)
  }
  if (!ok) throw new Error('login did not reach / for ' + email + ' (url ' + page.url() + ')')
  await page.getByRole('button', { name: 'Next beat', exact: true }).waitFor({ timeout: 15000 })
  const feed = await nextFeedResponse(st, before, 15000)
  await waitFor(async () => {
    const s = await getSession(page)
    return s && Array.isArray(s.beats) && s.beats.length > 0
  }, 5000, 50)
  return feed
}

async function getSession(page) {
  return page.evaluate(() => {
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k && k.startsWith('prod4me-feed:') && k.endsWith(':foryou')) {
        try { return JSON.parse(sessionStorage.getItem(k)) } catch { /* ignore */ }
      }
    }
    return null
  })
}

async function currentBeat(page) {
  const s = await getSession(page)
  if (!s) return null
  return { index: s.index, beat: s.beats[s.index], cursor: s.cursor, beats: s.beats }
}

async function clickNext(page) {
  const before = await currentBeat(page)
  const target = (before?.index ?? 0) + 1
  // nav lock is 600ms; if a click lands during the lock, retry once
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.getByRole('button', { name: 'Next beat', exact: true }).click()
    const changed = await waitFor(async () => {
      const s = await currentBeat(page)
      return s && s.index === target
    }, 700, 25)
    if (changed) return changed
    await sleep(650)
  }
  throw new Error('Next beat click did not advance index')
}

async function audioInfo(page) {
  return page.locator('audio').evaluate(a => ({
    duration: a.duration,
    currentTime: a.currentTime,
    paused: a.paused,
    muted: a.muted,
    loop: a.loop,
  }))
}

async function getEventsDb(userId, opts = {}) {
  return prisma.engagementEvent.findMany({
    where: {
      userId,
      ...(opts.beatId ? { beatId: opts.beatId } : {}),
      ...(opts.since ? { createdAt: { gte: opts.since } } : {}),
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true, beatId: true, type: true, metadata: true, createdAt: true },
  })
}

async function tasteVector(userId) {
  const rows = await prisma.$queryRaw`SELECT "tasteVector"::text AS v FROM "User" WHERE id = ${userId}`
  return rows[0]?.v ?? null
}

let passwordHash = null
async function resetAccount({ email, username, name = 'Diag User', role = 'ARTIST', interests = [], verified = true }) {
  if (!passwordHash) passwordHash = await bcrypt.hash(PASSWORD, 10)
  await prisma.user.deleteMany({ where: { email } })
  const tags = await prisma.tag.findMany({ where: { name: { in: interests } } })
  const user = await prisma.user.create({
    data: {
      email,
      username,
      name,
      role,
      password: passwordHash,
      emailVerifiedAt: verified ? new Date() : null,
      ...(tags.length ? { interests: { connect: tags.map(t => ({ id: t.id })) } } : {}),
    },
  })
  return user
}

function countByType(events) {
  const out = {}
  for (const e of events) out[e.type] = (out[e.type] ?? 0) + 1
  return out
}

function dbEvidence(events) {
  return events.map(e => ({ type: e.type, beatId: e.beatId, createdAt: e.createdAt.toISOString() }))
}

function netEvidence(st) {
  return st.eventsRequests.map(r => ({ method: r.method, at: new Date(r.at).toISOString(), body: r.body }))
}

function saveResults() {
  results.finishedAt = new Date().toISOString()
  fs.writeFileSync(OUT, JSON.stringify(results, null, 2))
}

async function sectionSignals(browser) {
  const user = await resetAccount({
    email: 'diag-signals@example.com',
    username: 'diag_signals',
    name: 'Diag Signals',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'signals')
  const out = { userId: user.id }
  await login(page, st, user.email)
  await sleep(100)

  // 1) SKIP under 3s: settle on beat index 1, wait 750ms (<3s), move past it.
  await clickNext(page) // index 1
  await sleep(750)
  const beat1 = await currentBeat(page)
  const markBeforeSkip = st.eventsRequests.length
  await clickNext(page) // index 2, beat1 was visible ~750ms
  const skipReq1 = await waitEventRequest(
    st,
    r => r.body?.beatId === beat1.beat.id && r.body?.type === 'SKIP',
    3000,
  )
  await sleep(400)
  const beat1Requests = st.eventsRequests
    .slice(markBeforeSkip)
    .filter(r => r.body?.beatId === beat1.beat.id && r.method === 'POST')
  const dbAfterSkip = await getEventsDb(user.id, { beatId: beat1.beat.id })
  out.skip_under_3s = {
    beatId: beat1.beat.id,
    title: beat1.beat.title,
    networkRequests: beat1Requests.map(r => r.body),
    networkTypes: countByType(beat1Requests.map(r => r.body)),
    dbTypes: countByType(dbAfterSkip),
    dbRows: dbEvidence(dbAfterSkip),
    skippedRequestSeen: Boolean(skipReq1),
  }
  log('signals skip:', JSON.stringify(out.skip_under_3s.networkTypes), 'db', JSON.stringify(out.skip_under_3s.dbTypes))

  // 2) STREAM at >=3s: now on beat index 2, stay 3.6s.
  const beat2 = await currentBeat(page)
  const markBeforeStream = st.eventsRequests.length
  await sleep(3700)
  await waitEventRequest(
    st,
    r => r.body?.beatId === beat2.beat.id && r.body?.type === 'STREAM',
    2500,
  )
  await sleep(300)
  const beat2Requests = st.eventsRequests
    .slice(markBeforeStream)
    .filter(r => r.body?.beatId === beat2.beat.id && r.method === 'POST')
  const dbAfterStream = await getEventsDb(user.id, { beatId: beat2.beat.id })
  out.stream_after_3s = {
    beatId: beat2.beat.id,
    title: beat2.beat.title,
    networkRequests: beat2Requests.map(r => r.body),
    networkTypes: countByType(beat2Requests.map(r => r.body)),
    dbTypes: countByType(dbAfterStream),
    dbRows: dbEvidence(dbAfterStream),
    streamCount: beat2Requests.filter(r => r.body?.type === 'STREAM').length,
  }
  log('signals stream:', JSON.stringify(out.stream_after_3s.networkTypes), 'db', JSON.stringify(out.stream_after_3s.dbTypes))

  // 3) PLAY_50 + PLAY_COMPLETE once per view, then loop second time.
  await clickNext(page) // index 3, leave beat2 after >3s (no SKIP)
  await sleep(200)
  const beat3 = await currentBeat(page)
  const markBeforePlay = st.eventsRequests.length
  const audio0 = await waitFor(async () => {
    const a = await audioInfo(page)
    return Number.isFinite(a.duration) && a.duration > 0 ? a : null
  }, 4000, 100)
  const duration = audio0?.duration ?? 12
  await waitFor(
    () => st.eventsRequests.some(r => r.body?.beatId === beat3.beat.id && r.body?.type === 'PLAY_50'),
    duration * 1000 + 4000,
    100,
  )
  const atPlay50 = st.eventsRequests.length
  await waitFor(
    () => st.eventsRequests.some(r => r.body?.beatId === beat3.beat.id && r.body?.type === 'PLAY_COMPLETE'),
    duration * 1000 + 5000,
    100,
  )
  await sleep(300)
  const dbAtComplete = await getEventsDb(user.id, { beatId: beat3.beat.id })
  const reqAtComplete = st.eventsRequests
    .slice(markBeforePlay)
    .filter(r => r.body?.beatId === beat3.beat.id && r.method === 'POST')
  const networkAtComplete = reqAtComplete.map(r => r.body)
  const completeReqIndex = st.eventsRequests.length
  // detect audio wrapping for the second loop
  let sawWrap = false
  let prevTime = (await audioInfo(page)).currentTime
  const wrapDeadline = Date.now() + duration * 1000 + 4000
  while (Date.now() < wrapDeadline && !sawWrap) {
    await sleep(150)
    const a = await audioInfo(page)
    if (a.currentTime + 0.8 < prevTime && prevTime > a.duration * 0.5) sawWrap = true
    prevTime = a.currentTime
  }
  await sleep(duration * 1000 + 1500)
  const reqAfterLoop = st.eventsRequests.slice(completeReqIndex).filter(r => r.method === 'POST')
  const dbAfterLoop = await getEventsDb(user.id, { beatId: beat3.beat.id })
  out.play_half_complete_loop = {
    beatId: beat3.beat.id,
    title: beat3.beat.title,
    audioDuration: duration,
    sawSecondLoop: sawWrap,
    networkAtComplete,
    networkAtCompleteTypes: countByType(networkAtComplete),
    dbAtCompleteTypes: countByType(dbAtComplete),
    dbAtCompleteRows: dbEvidence(dbAtComplete),
    networkAfterSecondLoop: reqAfterLoop.map(r => r.body),
    dbAfterSecondLoopTypes: countByType(dbAfterLoop),
    dbAfterSecondLoopRows: dbEvidence(dbAfterLoop),
    replayEventSeen: st.eventsRequests.some(r => r.body?.type === 'REPLAY'),
    newEventsOnSecondLoop: reqAfterLoop.length,
  }
  log('signals play/loop:', JSON.stringify(out.play_half_complete_loop.networkAtCompleteTypes),
    'loop2 new events:', reqAfterLoop.length, 'sawWrap', sawWrap)

  // 4) Like, Save, Share, Comment, Follow, Tag tap each exactly one event.
  await clickNext(page) // move to fresh beat4
  await sleep(250)
  const beat4 = await currentBeat(page)
  const markBeforeActions = st.eventsRequests.length
  const actionEvents = {}

  // Like
  await page.locator('button[aria-label^="Like beat"]').click()
  await waitEventRequest(st, r => r.body?.beatId === beat4.beat.id && r.body?.type === 'LIKE', 3000)
  await sleep(150)

  // Save
  await page.locator('button[aria-label^="Save beat"]').click()
  await waitEventRequest(st, r => r.body?.beatId === beat4.beat.id && r.body?.type === 'SAVE', 3000)
  await sleep(150)

  // Share -> Copy link
  await page.locator('button[aria-label^="Share beat"]').click()
  const shareBtn = page.getByRole('button', { name: /^(Copy link|Share via…)$/ })
  await shareBtn.waitFor({ timeout: 3000 })
  await shareBtn.click()
  await waitEventRequest(st, r => r.body?.beatId === beat4.beat.id && r.body?.type === 'SHARE', 4000)
  await sleep(150)

  // Comment
  await page.locator('button[aria-label^="Comment on beat"]').click()
  await page.getByLabel('Add a comment').fill('For You diagnostic comment')
  await page.getByLabel('Add a comment').press('Enter')
  await waitEventRequest(st, r => r.body?.beatId === beat4.beat.id && r.body?.type === 'COMMENT', 4000)
  await page.getByRole('button', { name: 'Close comments' }).click()
  await sleep(200)

  // Follow current producer
  let followClicked = false
  const followBtn = page.locator('button[aria-label^="Follow "]').first()
  if (await followBtn.count()) {
    await followBtn.click()
    followClicked = true
    await waitFor(() => st.followRequests.some(r => r.method === 'POST'), 3000, 50)
    await sleep(300)
  }

  // Tag tap (do last, changes feed to tag mode)
  const beat4Tags = beat4.beat.tags ?? []
  const tag = beat4Tags[0]
  let tagTapResponse = null
  if (tag) {
    const beforeTagFeed = st.feedResponses.length
    const btn = page.getByRole('button', { name: '#' + tag.replaceAll(' ', ''), exact: true }).first()
    await btn.click()
    await waitEventRequest(st, r => r.body?.type === 'TAG_TAP', 3000)
    const tagFeed = await nextFeedResponse(st, beforeTagFeed, 8000)
    await settleFeedResponses(st)
    tagTapResponse = tagFeed
    const tagBeats = tagFeed.json?.beats ?? []
    const tagHeaderVisible = await page.getByText('#' + tag.replaceAll(' ', ''), { exact: true }).first().isVisible().catch(() => false)
    actionEvents.tagTap = {
      tag,
      requestUrl: tagFeed.url,
      beatCount: tagBeats.length,
      allBeatsHaveTag: tagBeats.length > 0 && tagBeats.every(b => (b.tags ?? []).map(t => t.toLowerCase()).includes(tag.toLowerCase())),
      tagHeaderVisible,
      tagCounts: tagBeats.map(b => ({ tags: b.tags })),
    }
  }
  await sleep(400)
  const reqAfterActions = st.eventsRequests.slice(markBeforeActions).filter(r => r.method === 'POST')
  const dbAfterActions = await getEventsDb(user.id)
  out.interactions = {
    beatId: beat4.beat.id,
    followedProducer: followClicked,
    networkRequests: reqAfterActions.map(r => ({ at: new Date(r.at).toISOString(), body: r.body })),
    networkTypes: countByType(reqAfterActions.map(r => r.body)),
    followNetworkRequests: st.followRequests.map(r => ({ method: r.method, url: r.url })),
    dbTypesAllAccount: countByType(dbAfterActions),
    dbRowsAllAccount: dbEvidence(dbAfterActions),
    tagTap: actionEvents.tagTap,
  }
  log('signals interactions network:', JSON.stringify(out.interactions.networkTypes),
    'db:', JSON.stringify(out.interactions.dbTypesAllAccount))

  results.sections.signals = out
  saveResults()
  await context.close()
}

async function sectionFirstPageTrap(browser) {
  const user = await resetAccount({
    email: 'diag-newtrap@example.com',
    username: 'diag_newtrap',
    name: 'Diag New Trap',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'newtrap')
  const feed = await login(page, st, user.email)
  const page1 = feed.json
  const first10 = (page1?.beats ?? []).slice(0, 10)
  const trapCount = first10.filter(b => (b.tags ?? []).map(t => t.toLowerCase()).includes('trap')).length
  const out = {
    userId: user.id,
    coldStart: page1?.coldStart,
    first10: first10.map(b => ({ id: b.id, title: b.title, producerId: b.producerId, tags: b.tags })),
    trapCount,
    pass: trapCount >= 6,
  }
  log('first page trap count:', trapCount, '/ 10 coldStart', page1?.coldStart)

  // Refresh gives a different first page still matching taste.
  const beforeRefresh = st.feedResponses.length
  await page.getByRole('button', { name: 'Refresh feed', exact: true }).click()
  const refresh = await nextFeedResponse(st, beforeRefresh, 10000)
  const refreshed = refresh.json?.beats ?? []
  const beforeIds = first10.map(b => b.id)
  const afterIds = refreshed.map(b => b.id)
  out.refresh = {
    requestUrl: refresh.url,
    status: refresh.status,
    differentSet: afterIds.some(id => !beforeIds.includes(id)) || afterIds.join(',') !== beforeIds.join(','),
    differentFirstBeat: afterIds[0] !== beforeIds[0],
    trapCount: refreshed.filter(b => (b.tags ?? []).map(t => t.toLowerCase()).includes('trap')).length,
    beats: refreshed.map(b => ({ id: b.id, tags: b.tags })),
  }
  log('refresh different:', out.refresh.differentSet, 'trap', out.refresh.trapCount, '/', refreshed.length)

  results.sections.first_page_trap = out
  saveResults()
  await context.close()
}

async function sectionInteractionsTag(browser) {
  // covered in signals + also test tag tap/refresh on a fresh user? kept for tag feed response evidence in signals.
}

async function sectionAdaptation(browser) {
  const user = await resetAccount({
    email: 'diag-adapt@example.com',
    username: 'diag_adapt',
    name: 'Diag Adapt',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'adapt')
  const initialFeed = await login(page, st, user.email)
  const page1 = initialFeed.json
  const page1Beats = page1?.beats ?? []
  const countDrill = beats => beats.filter(b => (b.tags ?? []).map(t => t.toLowerCase()).includes('drill')).length
  await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded' })
  const out = {
    userId: user.id,
    initialInterest: ['trap'],
    page1: {
      beatCount: page1Beats.length,
      drillCount: countDrill(page1Beats),
      trapCount: page1Beats.filter(b => (b.tags ?? []).includes('trap')).length,
      coldStart: page1?.coldStart,
      nextCursor: page1?.nextCursor,
      beats: page1Beats.map(b => ({ id: b.id, tags: b.tags, producerId: b.producerId })),
    },
  }
  log('adapt page1 drill:', out.page1.drillCount, 'trap:', out.page1.trapCount, 'cold', page1.coldStart)

  // Pick 3 drill beats and 3 non-drill beats. Prefer page1 beats for the
  // non-drill skips so the page-before reflects them; pick drill beats from
  // the catalog (visible in feed or eligible) for completes.
  const drillBeats = await prisma.beat.findMany({
    where: { exclusiveSold: false, producerId: { not: user.id }, tags: { some: { name: 'drill' } } },
    select: { id: true, title: true, tags: { select: { name: true } } },
    take: 20,
  })
  const nonDrillPageBeats = page1Beats.filter(b => !(b.tags ?? []).map(t => t.toLowerCase()).includes('drill'))
  const drillPageBeats = page1Beats.filter(b => (b.tags ?? []).map(t => t.toLowerCase()).includes('drill'))
  const chosenDrill = [...drillPageBeats.map(b => ({ id: b.id, title: b.title, tags: b.tags })),
    ...drillBeats.filter(d => !drillPageBeats.some(b => b.id === d.id)).map(d => ({ id: d.id, title: d.title, tags: d.tags.map(t => t.name) }))]
    .slice(0, 3)
  const chosenNonDrill = [...nonDrillPageBeats.map(b => ({ id: b.id, title: b.title, tags: b.tags })),
    ...(await prisma.beat.findMany({
      where: {
        exclusiveSold: false,
        producerId: { not: user.id },
        id: { notIn: page1Beats.map(b => b.id) },
        tags: { none: { name: 'drill' } },
      },
      select: { id: true, title: true, tags: { select: { name: true } } },
      take: 10,
    })).map(d => ({ id: d.id, title: d.title, tags: d.tags.map(t => t.name) }))
  ].slice(0, 3)
  out.actions = {
    completedDrill: chosenDrill,
    skippedNonDrill: chosenNonDrill,
    perEventDrillCount: [],
    perEventColdStart: [],
  }

  // Run the 6 actions one at a time. After each event, immediately fetch a
  // fresh feed page (no cursor) AND a settled one after 150ms to see when the
  // change is reflected and whether the vector has finished updating.
  const feedFetches = []
  for (let i = 0; i < 6; i++) {
    const isDrill = i < 3
    const beat = isDrill ? chosenDrill[i] : chosenNonDrill[i - 3]
    const type = isDrill ? 'PLAY_COMPLETE' : 'SKIP'
    const beforeReqCount = st.eventsRequests.length
    const beforeFeedCount = st.feedResponses.length
    const postAt = Date.now()
    await page.evaluate(
      async ({ beatId, type }) => {
        const r = await fetch('/api/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ beatId, type }),
        })
        return { status: r.status, json: await r.json() }
      },
      { beatId: beat.id, type },
    )
    await waitEventRequest(st, r => r.body?.beatId === beat.id && r.body?.type === type, 3000)
    const immStart = Date.now()
    const immediate = await page.evaluate(async () => {
      const r = await fetch('/api/feed')
      return { status: r.status, json: await r.json() }
    })
    const immediateEnd = Date.now()
    await sleep(400)
    const settled = await page.evaluate(async () => {
      const r = await fetch('/api/feed')
      return { status: r.status, json: await r.json() }
    })
    const vec = await tasteVector(user.id)
    const immediateDrill = countDrill(immediate.json?.beats ?? [])
    const settledDrill = countDrill(settled.json?.beats ?? [])
    const immediateRankedDrill = countDrill((immediate.json?.beats ?? []).slice(0, 8))
    const settledRankedDrill = countDrill((settled.json?.beats ?? []).slice(0, 8))
    out.actions.perEventDrillCount.push({
      step: i + 1,
      action: `${type} on ${isDrill ? 'drill' : 'non-drill'} beat`,
      beatId: beat.id,
      beatTags: beat.tags,
      immediateDrillCount: immediateDrill,
      settledDrillCount: settledDrill,
      immediateRankedDrillCount: immediateRankedDrill,
      settledRankedDrillCount: settledRankedDrill,
      immediateColdStart: immediate.json?.coldStart,
      settledColdStart: settled.json?.coldStart,
      vectorNonNull: Boolean(vec),
      immediateFetchMs: immediateEnd - immStart,
      postAt,
      immediateRequestCountDelta: st.eventsRequests.length - beforeReqCount,
      feedResponseIndex: beforeFeedCount,
    })
    feedFetches.push({ immediate: immediate.json, settled: settled.json })
    log(`adapt step ${i + 1} ${type}: immediate drill ${immediateDrill}, settled ${settledDrill}, cold ${immediate.json?.coldStart}/${settled.json?.coldStart}, vec ${Boolean(vec)}`)
  }
  await settleFeedResponses(st)

  // Next page after the 6 actions: use page1's cursor from before actions.
  const cursor = page1.nextCursor
  const nextPage = await page.evaluate(async cursor => {
    const r = await fetch('/api/feed?cursor=' + encodeURIComponent(cursor))
    return { status: r.status, json: await r.json() }
  }, cursor)
  const nextDrill = countDrill(nextPage.json?.beats ?? [])
  const nextBeats = nextPage.json?.beats ?? []
  out.nextPageAfterActions = {
    cursorUsed: Boolean(cursor),
    status: nextPage.status,
    beatCount: nextBeats.length,
    drillCount: nextDrill,
    trapCount: nextBeats.filter(b => (b.tags ?? []).includes('trap')).length,
    coldStart: nextPage.json?.coldStart,
    moreDrillThanPageBefore: nextDrill > out.page1.drillCount,
    beats: nextBeats.map(b => ({ id: b.id, tags: b.tags, producerId: b.producerId })),
  }
  log('adapt next page drill:', nextDrill, 'vs page1', out.page1.drillCount, 'more?', out.nextPageAfterActions.moreDrillThanPageBefore)

  // How many beats/events until the feed reflects more drill than page1:
  const firstStepMore = out.actions.perEventDrillCount.findIndex(x => x.settledDrillCount > out.page1.drillCount)
  out.howManyBeatsToReflect = firstStepMore >= 0 ? firstStepMore + 1 : null
  out.perEvent = feedFetches
  out.dbTypes = countByType(await getEventsDb(user.id))
  out.dbRows = dbEvidence(await getEventsDb(user.id))
  out.networkRequests = netEvidence(st)
  out.tasteVectorFinal = await tasteVector(user.id)
  results.sections.adaptation = out
  saveResults()
  await context.close()
}

async function sectionRace(browser) {
  // Controlled race measurement: baseline vector, then strong event + immediate
  // feed request, with a DB poller detecting when tasteVector changes.
  const user = await resetAccount({
    email: 'diag-race@example.com',
    username: 'diag_race',
    name: 'Diag Race',
    interests: ['trap'],
  })
  // seed baseline with 5 LIKE events on trap beats via DB so user is out of cold start
  const trapBeats = await prisma.beat.findMany({
    where: { tags: { some: { name: 'trap' } }, exclusiveSold: false },
    select: { id: true },
    take: 5,
  })
  const baselineEvents = []
  for (let i = 0; i < trapBeats.length; i++) {
    baselineEvents.push({
      userId: user.id,
      beatId: trapBeats[i].id,
      type: 'LIKE',
      createdAt: new Date(Date.now() - (i + 1) * 60000),
    })
  }
  await prisma.engagementEvent.createMany({ data: baselineEvents })
  // build vector via API? just create one event through HTTP or import? use raw vector from known tags:
  // Trigger rebuild through a harmless event endpoint is easier after login; instead compute using a LIKE on a fresh beat.
  const { context, page, st } = await newPage(browser, 'race')
  await login(page, st, user.email)
  await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded' })
  // wait for baseline vector to be built? baseline events inserted directly; no vector yet. Post a LIKE via API and wait settled.
  const drillBeat = await prisma.beat.findFirst({
    where: { tags: { some: { name: 'drill' } }, exclusiveSold: false },
    select: { id: true },
  })
  await page.evaluate(async ({ beatId }) => {
    await fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beatId, type: 'PLAY_COMPLETE' }) })
  }, { beatId: drillBeat.id })
  await sleep(500)
  const baselineVec = await tasteVector(user.id)
  const raceTrials = []
  const likeBeats = await prisma.beat.findMany({
    where: { id: { notIn: [...trapBeats.map(b => b.id), drillBeat.id] }, exclusiveSold: false, tags: { some: { name: 'drill' } } },
    select: { id: true },
    take: 5,
  })
  for (let trial = 0; trial < 4; trial++) {
    const beatId = likeBeats[trial].id
    const beforeVec = await tasteVector(user.id)
    let changedAt = null
    let polling = true
    const pollPromise = (async () => {
      while (polling) {
        const v = await tasteVector(user.id)
        if (v !== beforeVec && changedAt === null) changedAt = Date.now()
        await sleep(2)
      }
    })()
    const beforeEventsRes = st.eventsResponses.length
    const beforeFeedRes = st.feedResponses.length
    const startAt = Date.now()
    const res = await page.evaluate(async ({ beatId }) => {
      const evFetch = fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ beatId, type: 'LIKE' }),
      })
      const feedFetch = fetch('/api/feed?refresh=1')
      const [ev, fd] = await Promise.all([evFetch, feedFetch])
      return { evStatus: ev.status, feedStatus: fd.status }
    }, { beatId })
    const endAt = Date.now()
    // allow poller to observe any late update
    await sleep(120)
    polling = false
    await pollPromise
    const evResp = st.eventsResponses[beforeEventsRes]
    const feedResp = st.feedResponses[beforeFeedRes]
    raceTrials.push({
      trial: trial + 1,
      eventStatus: res.evStatus,
      feedStatus: res.feedStatus,
      eventStartedAt: startAt,
      eventResponseAt: evResp?.at ?? null,
      feedResponseAt: feedResp?.at ?? null,
      vectorChangedAt: changedAt,
      feedFinishedBeforeVectorUpdate: changedAt === null ? true : Boolean(feedResp && feedResp.at < changedAt),
      msFeedAfterEventResponse: evResp && feedResp ? feedResp.at - evResp.at : null,
      msVectorAfterEventResponse: evResp && changedAt ? changedAt - evResp.at : null,
      totalMs: endAt - startAt,
      feedColdStart: null,
    })
    await sleep(150)
  }
  await settleFeedResponses(st)
  results.sections.race = {
    userId: user.id,
    baselineVectorNonNull: Boolean(baselineVec),
    trials: raceTrials,
    anyTrialFeedBeforeVectorUpdate: raceTrials.some(t => t.feedFinishedBeforeVectorUpdate),
    networkEventRequests: netEvidence(st),
    dbRows: dbEvidence(await getEventsDb(user.id)),
  }
  log('race trials feedBeforeVector:', raceTrials.map(t => `${t.trial}:${t.feedFinishedBeforeVectorUpdate}(${t.msVectorAfterEventResponse}ms)`).join(' '))
  saveResults()
  await context.close()
}

async function sectionPages(browser) {
  const user = await resetAccount({
    email: 'diag-pages@example.com',
    username: 'diag_pages',
    name: 'Diag Pages',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'pages')
  await login(page, st, user.email)
  await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded' })
  await sleep(100)
  const pages = []
  let cursor = null
  for (let i = 0; i < 5; i++) {
    const url = '/api/feed' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : '')
    const feedBefore = st.feedResponses.length
    const started = Date.now()
    const data = await page.evaluate(async url => {
      const r = await fetch(url)
      return { status: r.status, json: await r.json() }
    }, url)
    const dur = Date.now() - started
    const resp = await nextFeedResponse(st, feedBefore - 1, 10000)
    pages.push({
      index: i + 1,
      url,
      status: data.status,
      durationMs: dur,
      responseDurationMs: resp.durationMs,
      beatCount: (data.json?.beats ?? []).length,
      beats: (data.json?.beats ?? []).map(b => ({ id: b.id, producerId: b.producerId, tags: b.tags })),
    })
    cursor = data.json?.nextCursor ?? null
  }
  await settleFeedResponses(st)
  const allIds = pages.flatMap(p => p.beats.map(b => b.id))
  const duplicates = allIds.filter((id, idx) => allIds.indexOf(id) !== idx)
  const producerCounts = pages.map(p => {
    const counts = {}
    for (const b of p.beats) counts[b.producerId] = (counts[b.producerId] ?? 0) + 1
    const max = Math.max(0, ...Object.values(counts))
    const offenders = Object.entries(counts).filter(([, n]) => n > 2)
    return { page: p.index, maxPerProducer: max, offenders }
  })
  const eligibleProducers = await prisma.beat.findMany({
    where: { exclusiveSold: false, producerId: { not: user.id } },
    select: { producerId: true },
    distinct: ['producerId'],
  })
  const out = {
    userId: user.id,
    pages: pages.map(p => ({
      index: p.index,
      status: p.status,
      beatCount: p.beatCount,
      durationMs: p.durationMs,
      responseDurationMs: p.responseDurationMs,
      beats: p.beats,
    })),
    totalBeats: allIds.length,
    uniqueBeats: new Set(allIds).size,
    duplicates,
    noDuplicates: duplicates.length === 0,
    producerCounts,
    noProducerOver2: producerCounts.every(p => p.maxPerProducer <= 2),
    availableProducerCount: eligibleProducers.length,
    maxCursorResponseMs: Math.max(...pages.map(p => p.responseDurationMs ?? p.durationMs)),
    slowCursorRequests: pages.filter(p => (p.responseDurationMs ?? p.durationMs) > 1000).map(p => ({ page: p.index, ms: p.responseDurationMs ?? p.durationMs })),
    consoleErrors: st.consoleErrors,
    pageErrors: st.pageErrors,
  }
  log('pages:', pages.map(p => p.beatCount).join(','), 'dupes', duplicates.length,
    'maxProducer', Math.max(...producerCounts.map(p => p.maxPerProducer)),
    'maxCursorMs', Math.round(out.maxCursorResponseMs))
  results.sections.pages = out
  saveResults()

  // UI scrolling to next page latency: fresh feed, click Next to the edge.
  await page.evaluate(() => sessionStorage.clear())
  const uiFeedBefore = st.feedResponses.length
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Next beat', exact: true }).waitFor({ timeout: 10000 })
  await nextFeedResponse(st, uiFeedBefore, 15000)
  let prefetchClickAt = null
  let prefetchResponse = null
  let reached = 0
  const uiStart = Date.now()
  while (Date.now() - uiStart < 20000 && !prefetchResponse) {
    const clickAt = Date.now()
    await page.getByRole('button', { name: 'Next beat', exact: true }).click()
    await sleep(650)
    reached++
    const req = st.feedRequests.find(r => new URL(r.url).searchParams.has('cursor') && r.at >= clickAt - 100)
    if (req && !prefetchClickAt) prefetchClickAt = clickAt
    if (req) {
      const resp = st.feedResponses.find(x => x.requestAt === req.at)
      if (resp) prefetchResponse = resp
    }
  }
  await sleep(300)
  const pageState = await getSession(page)
  const cursorReqs = st.feedRequests.filter(r => new URL(r.url).searchParams.has('cursor'))
  const cursorFetchDuration = prefetchResponse?.durationMs ?? null
  const uiNextPageLoadedMs = prefetchResponse && prefetchClickAt ? prefetchResponse.at - prefetchClickAt : null
  results.sections.pages.uiScroll = {
    nextClicksBeforeCursorFetch: reached,
    cursorFetchDurationMs: cursorFetchDuration,
    nextPageLoadedMs: uiNextPageLoadedMs,
    finalBeatsLoaded: pageState?.beats?.length ?? null,
    finalIndex: pageState?.index ?? null,
    cursorRequests: cursorReqs.map(r => ({
      at: r.at,
      url: r.url,
      responseAt: st.feedResponses.find(x => x.requestAt === r.at)?.at ?? null,
      durationMs: st.feedResponses.find(x => x.requestAt === r.at)?.durationMs ?? null,
    })),
    consoleErrors: st.consoleErrors,
    pageErrors: st.pageErrors,
  }
  log('ui scroll next page:', uiNextPageLoadedMs, 'ms cursor fetch', cursorFetchDuration, 'ms')
  saveResults()
  await context.close()
}

async function sectionSkipExclusion(browser) {
  const user = await resetAccount({
    email: 'diag-skipseg@example.com',
    username: 'diag_skipseg',
    name: 'Diag Skip Segment',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'skipseg')
  const feed = await login(page, st, user.email)
  await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded' })
  const page1 = feed.json?.beats ?? []
  const skipped = page1.slice(0, 2).map(b => b.id)
  for (const beatId of skipped) {
    await page.evaluate(async beatId => {
      await fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beatId, type: 'SKIP' }) })
    }, beatId)
  }
  await sleep(300)
  // same-session next pages using the cursor chain
  const sessionPages = []
  let cursor = feed.json?.nextCursor ?? null
  for (let i = 0; i < 4; i++) {
    const data = await page.evaluate(async cursor => {
      const r = await fetch('/api/feed?cursor=' + encodeURIComponent(cursor))
      return await r.json()
    }, cursor)
    sessionPages.push((data.beats ?? []).map(b => b.id))
    cursor = data.nextCursor ?? null
    if (!cursor) break
  }
  // fresh-session page 1 (no cursor): skipped beats should be excluded by 7-day rule
  const fresh1 = await page.evaluate(async () => (await (await fetch('/api/feed')).json()).beats.map(b => b.id))
  const fresh2 = await page.evaluate(async () => {
    const r = await fetch('/api/feed')
    const data = await r.json()
    const r2 = await fetch('/api/feed?cursor=' + encodeURIComponent(data.nextCursor))
    return (await r2.json()).beats.map(b => b.id)
  })
  // backdate the two SKIP events to 6 days ago (still inside 7 days)
  await prisma.engagementEvent.updateMany({
    where: { userId: user.id, type: 'SKIP', beatId: { in: skipped } },
    data: { createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) },
  })
  const sixDays1 = await page.evaluate(async () => (await (await fetch('/api/feed')).json()).beats.map(b => b.id))
  // and 8 days ago (outside window) to confirm the rule boundary
  await prisma.engagementEvent.updateMany({
    where: { userId: user.id, type: 'SKIP', beatId: { in: skipped } },
    data: { createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
  })
  const eightDays = await page.evaluate(async () => (await (await fetch('/api/feed')).json()).beats.map(b => b.id))
  const out = {
    userId: user.id,
    skippedIds: skipped,
    sessionPagesContainSkipped: sessionPages.flat().filter(id => skipped.includes(id)),
    freshPage1ContainsSkipped: fresh1.filter(id => skipped.includes(id)),
    freshPage2ContainsSkipped: fresh2.filter(id => skipped.includes(id)),
    sixDaysPage1ContainsSkipped: sixDays1.filter(id => skipped.includes(id)),
    eightDaysPage1ContainsSkipped: eightDays.filter(id => skipped.includes(id)),
    eightDaysSeenInFirstPage: eightDays.filter(id => skipped.includes(id)),
    dbSkippedRows: dbEvidence(await getEventsDb(user.id)),
    networkRequests: netEvidence(st),
  }
  log('skip exclusion session:', out.sessionPagesContainSkipped.length,
    'fresh:', out.freshPage1ContainsSkipped.length,
    '6d:', out.sixDaysPage1ContainsSkipped.length,
    '8d-in-first-page:', out.eightDaysSeenInFirstPage.length)
  results.sections.skip_exclusion = out
  saveResults()
  await context.close()
}

async function sectionFollowing(browser) {
  const user = await resetAccount({
    email: 'diag-follow@example.com',
    username: 'diag_follow',
    name: 'Diag Follow',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'follow')
  const feed = await login(page, st, user.email)
  const pageBeats = feed.json?.beats ?? []
  const producers = [...new Set(pageBeats.map(b => b.producerId))].slice(0, 2)
  for (const producerId of producers) {
    await page.evaluate(async id => {
      await fetch('/api/follows/' + id, { method: 'POST' })
    }, producerId)
  }
  await sleep(300)
  const followRespBefore = st.feedResponses.length
  const following = await page.evaluate(async () => {
    const r = await fetch('/api/feed?mode=following')
    return { status: r.status, json: await r.json() }
  })
  // also click the Following tab in UI and check first beat
  const tabBefore = st.feedResponses.length
  await page.getByRole('button', { name: 'Following', exact: true }).click()
  const tabFeed = await nextFeedResponse(st, tabBefore, 10000)
  await sleep(200)
  const uiTitle = await page.locator('h1').first().textContent().catch(() => null)
  const beats = following.json?.beats ?? []
  const rows = await prisma.beat.findMany({
    where: { id: { in: beats.map(b => b.id) } },
    select: { id: true, createdAt: true, producerId: true },
  })
  const createdMap = new Map(rows.map(r => [r.id, r.createdAt.getTime()]))
  const times = beats.map(b => createdMap.get(b.id) ?? 0)
  const newestFirst = times.every((t, i) => i === 0 || times[i - 1] >= t)
  const onlyFollowed = beats.every(b => producers.includes(b.producerId))
  const out = {
    userId: user.id,
    followedProducerIds: producers,
    status: following.status,
    beatCount: beats.length,
    onlyFollowed,
    newestFirst,
    firstBeatCreatedAt: beats[0] ? new Date(createdMap.get(beats[0].id)).toISOString() : null,
    lastBeatCreatedAt: beats.length ? new Date(createdMap.get(beats[beats.length - 1].id)).toISOString() : null,
    times,
    uiTab: {
      requestUrl: tabFeed.url,
      firstTitle: tabFeed.json?.beats?.[0]?.title ?? null,
      uiTitle,
      titlesMatch: (tabFeed.json?.beats?.[0]?.title ?? null) === uiTitle,
    },
    followedViaNetwork: st.followRequests.map(r => ({ method: r.method, url: r.url })),
  }
  log('following onlyFollowed', onlyFollowed, 'newestFirst', newestFirst, 'beats', beats.length)
  results.sections.following = out
  saveResults()
  await context.close()
}

async function sectionGuest(browser) {
  const before = await prisma.engagementEvent.count()
  const { context, page, st } = await newPage(browser, 'guest')
  const t0 = Date.now()
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
  await waitFor(() => page.url().includes('/explore'), 5000, 50)
  await page.getByRole('button', { name: 'Next beat', exact: true }).waitFor({ timeout: 10000 })
  const startUrl = page.url()
  await sleep(3600)
  await page.getByRole('button', { name: 'Next beat', exact: true }).click()
  await sleep(800)
  await page.getByRole('button', { name: 'Next beat', exact: true }).click()
  await sleep(800)
  const after = await prisma.engagementEvent.count()
  const out = {
    startUrl,
    landedOnExplore: new URL(startUrl).pathname === '/explore',
    eventsApiRequests: st.eventsRequests.map(r => r.body),
    eventsApiCount: st.eventsRequests.length,
    totalDbEventsBefore: before,
    totalDbEventsAfter: after,
    totalDbEventsDelta: after - before,
    consoleErrors: st.consoleErrors,
    pageErrors: st.pageErrors,
    requestFailures: st.requestFailures,
    elapsedMs: Date.now() - t0,
  }
  log('guest events api:', st.eventsRequests.length, 'db delta', after - before, 'errors', st.consoleErrors.length + st.pageErrors.length)
  results.sections.guest = out
  saveResults()
  await context.close()
}

async function sectionProducerOwnBeat(browser) {
  const producer = await prisma.user.findFirst({
    where: { email: 'dev-producer-10@prod4me.dev' },
    select: { id: true, email: true, beats: { select: { id: true, title: true }, take: 1 } },
  })
  const ownBeat = producer.beats[0]
  const { context, page, st } = await newPage(browser, 'producer')
  const target = '/?open=beat&id=' + encodeURIComponent(ownBeat.id)
  await page.goto(BASE + '/login?callbackUrl=' + encodeURIComponent(target), { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  let logged = false
  for (let attempt = 0; attempt < 3 && !logged; attempt++) {
    await page.getByLabel('Email, username, or phone').fill(producer.email)
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Log in', exact: true }).click()
    logged = Boolean(await waitFor(() => {
      try { return new URL(page.url()).pathname === '/' } catch { return false }
    }, 7000, 100))
    if (!logged) await page.waitForTimeout(400)
  }
  await waitFor(async () => {
    const t = await page.locator('h1').first().textContent().catch(() => '')
    return t === ownBeat.title
  }, 15000, 100)
  await sleep(300)
  const t0 = new Date()
  await sleep(3300) // stay on own beat >= 3s
  const uiTitle = await page.locator('h1').first().textContent()
  const followButtonsOnOwnBeat = await page.locator('button[aria-label^="Follow "]').count()
  await page.locator('button[aria-label^="Like beat"]').click().catch(() => {})
  await sleep(350)
  await page.locator('button[aria-label^="Save beat"]').click().catch(() => {})
  await sleep(350)
  await page.locator('button[aria-label^="Share beat"]').click().catch(() => {})
  const shareBtn = page.getByRole('button', { name: /^(Copy link|Share via…)$/ })
  if (await shareBtn.count()) await shareBtn.click().catch(() => {})
  await sleep(350)
  await page.locator('button[aria-label^="Comment on beat"]').click().catch(() => {})
  if (await page.getByLabel('Add a comment').count()) {
    await page.getByLabel('Add a comment').fill('Producer own beat diagnostic comment')
    await page.getByLabel('Add a comment').press('Enter')
    await sleep(500)
    await page.getByRole('button', { name: 'Close comments' }).click().catch(() => {})
  }
  await sleep(300)
  const tagButtons = page.locator('button').filter({ hasText: /^#/ })
  let tagClicked = null
  if (await tagButtons.count()) {
    tagClicked = (await tagButtons.first().textContent())?.trim()
    await tagButtons.first().click().catch(() => {})
    await sleep(700)
  }
  await sleep(500)
  const ownBeatRows = await prisma.engagementEvent.findMany({
    where: { userId: producer.id, beatId: ownBeat.id, createdAt: { gte: t0 } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, beatId: true, type: true, createdAt: true },
  })
  const ownBeatNetwork = st.eventsRequests.filter(r => r.body?.beatId === ownBeat.id)
  const out = {
    producerId: producer.id,
    email: producer.email,
    ownBeatId: ownBeat.id,
    ownBeatTitle: ownBeat.title,
    uiTitle,
    tagClicked,
    followButtonsOnOwnBeat,
    eventsApiRequestsOnOwnBeat: ownBeatNetwork.map(r => ({ at: new Date(r.at).toISOString(), body: r.body })),
    eventsApiRequestsAll: st.eventsRequests.map(r => ({ at: new Date(r.at).toISOString(), body: r.body })),
    eventsApiResponses: st.eventsResponses.map(r => ({ status: r.status, body: r.body })),
    dbRowsOwnBeatSinceStart: dbEvidence(ownBeatRows),
    dbTypes: countByType(ownBeatRows),
    consoleErrors: st.consoleErrors,
    pageErrors: st.pageErrors,
  }
  log('producer own beat network events on own beat:', ownBeatNetwork.length,
    'db rows own beat:', ownBeatRows.length, JSON.stringify(out.dbTypes))
  results.sections.producer_own_beat = out
  saveResults()
  await context.close()
}

async function sectionUnverified(browser) {
  const email = 'for-you-unverified-diag@example.com'
  const username = 'diag_unverified'
  await prisma.user.deleteMany({ where: { OR: [{ email }, { username }] } })
  const { context, page, st } = await newPage(browser, 'unverified')
  const t0 = new Date()
  await page.goto(`${BASE}/signup`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(450)
  await page.getByLabel('Name', { exact: true }).fill('Diag Unverified')
  await page.getByLabel('Username', { exact: true }).fill(username)
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill('Sup3rSecret!pass')
  await page.getByLabel('Confirm password', { exact: true }).fill('Sup3rSecret!pass')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByText('Choose your role', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: /Artist/ }).first().click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await page.waitForURL(u => u.pathname === '/verify-pending', { timeout: 20000 })
  const verifyHeading = await page.locator('h1').first().textContent()
  await page.getByRole('link', { name: 'Continue browsing without verifying' }).click()
  await page.waitForURL(u => u.pathname === '/', { timeout: 15000 })
  await page.getByRole('button', { name: 'Next beat', exact: true }).waitFor({ timeout: 10000 })
  await sleep(3600) // STREAM
  await page.getByRole('button', { name: 'Next beat', exact: true }).click()
  await sleep(700)
  const beat2 = await currentBeat(page)
  await page.getByRole('button', { name: 'Next beat', exact: true }).click() // skip beat2
  await sleep(700)
  await page.locator('button[aria-label^="Like beat"]').click().catch(() => {})
  await sleep(800)
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, emailVerifiedAt: true, role: true } })
  const events = user ? await getEventsDb(user.id, { since: t0 }) : []
  const out = {
    email,
    userId: user?.id ?? null,
    emailVerifiedAt: user?.emailVerifiedAt ?? null,
    verifyHeading,
    eventsApiRequests: st.eventsRequests.map(r => ({ at: new Date(r.at).toISOString(), body: r.body })),
    eventsApiResponses: st.eventsResponses.map(r => ({ status: r.status, body: r.body })),
    dbRows: dbEvidence(events),
    dbTypes: countByType(events),
    listeningRecorded: events.some(e => ['STREAM', 'SKIP', 'PLAY_50', 'PLAY_COMPLETE'].includes(e.type)),
    consoleErrors: st.consoleErrors,
    pageErrors: st.pageErrors,
  }
  log('unverified events network:', st.eventsRequests.length, 'statuses', st.eventsResponses.map(r => r.status).join(','),
    'db:', events.length, JSON.stringify(out.dbTypes))
  results.sections.unverified = out
  saveResults()
  await context.close()
}

async function sectionStreamZeroWeight(browser) {
  const user = await resetAccount({
    email: 'diag-stream@example.com',
    username: 'diag_stream',
    name: 'Diag Stream',
    interests: ['trap'],
  })
  const { context, page, st } = await newPage(browser, 'streamzero')
  await login(page, st, user.email)
  await page.goto(`${BASE}/explore`, { waitUntil: 'domcontentloaded' })
  const beats = await prisma.beat.findMany({
    where: { durationSec: 12, exclusiveSold: false, producerId: { not: user.id } },
    select: { id: true },
    take: 5,
  })
  for (const b of beats) {
    await page.evaluate(async beatId => {
      await fetch('/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ beatId, type: 'STREAM' }) })
    }, b.id)
  }
  await sleep(500)
  const vec = await tasteVector(user.id)
  const feedBefore = st.feedResponses.length
  const feed = await page.evaluate(async () => {
    const r = await fetch('/api/feed')
    return { status: r.status, json: await r.json() }
  })
  const events = await getEventsDb(user.id)
  const out = {
    userId: user.id,
    streamEventsPosted: beats.length,
    dbTypes: countByType(events),
    tasteVectorAfterStreams: vec,
    tasteVectorIsNull: vec === null,
    coldStartStillTrue: feed.json?.coldStart,
    networkEventRequests: st.eventsRequests.length,
  }
  log('stream-only: db', JSON.stringify(out.dbTypes), 'vector null', out.tasteVectorIsNull, 'coldStart', out.coldStartStillTrue)
  results.sections.stream_zero_weight = out
  saveResults()
  await context.close()
}

async function main() {
  const browser = await chromium.launch({
    args: ['--autoplay-policy=no-user-gesture-required'],
  })
  const sections = process.argv.slice(2)
  const all = {
    signals: sectionSignals,
    firsttrap: sectionFirstPageTrap,
    adapt: sectionAdaptation,
    race: sectionRace,
    pages: sectionPages,
    skipexcl: sectionSkipExclusion,
    following: sectionFollowing,
    guest: sectionGuest,
    producer: sectionProducerOwnBeat,
    unverified: sectionUnverified,
    streamzero: sectionStreamZeroWeight,
  }
  const run = sections.length ? sections : Object.keys(all)
  for (const name of run) {
    const fn = all[name]
    if (!fn) throw new Error('unknown section ' + name)
    log(`\n=== ${name} ===`)
    try {
      await fn(browser)
    } catch (err) {
      console.error(`section ${name} failed:`, err)
      results.sections[name] = { error: String(err?.stack ?? err) }
      saveResults()
    }
  }
  await browser.close()
  await prisma.$disconnect()
  saveResults()
  log('\nresults written to', OUT)
}

main().catch(async err => {
  console.error(err)
  await prisma.$disconnect().catch(() => {})
  process.exit(1)
})
