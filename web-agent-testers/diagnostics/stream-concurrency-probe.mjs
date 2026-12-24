// Local-only probe for /api/events dedupe under concurrent requests.
import { createRequire } from 'node:module'
const require = createRequire('C:/Users/premi/.web-agent-testers/')
const { chromium } = require('playwright')
const { PrismaClient } = createRequire(import.meta.url)('@prisma/client')
const prisma = new PrismaClient()
const dbHost = new URL(process.env.DATABASE_URL || '').hostname
if (!['localhost', '127.0.0.1', '::1'].includes(dbHost)) throw new Error('Refusing non-local DB: ' + dbHost)
const BASE = 'http://localhost:3101'

async function login(context, email, password) {
  const csrf = await (await context.request.get(`${BASE}/api/auth/csrf`)).json()
  const res = await context.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken: csrf.csrfToken, identifier: email, password, callbackUrl: `${BASE}/`, json: 'true' },
    headers: { 'X-Auth-Return-Redirect': '1' },
  })
  if (!res.ok()) throw new Error(`login failed ${res.status()}`)
}

const user = await prisma.user.findUnique({ where: { email: process.env.WAT_PROFILE_AMELIE_EMAIL } })
const beat = await prisma.beat.findFirst({ where: { title: 'Window Loose Beat' } })
if (!user || !beat) throw new Error('missing probe fixtures')
await prisma.engagementEvent.deleteMany({ where: { userId: user.id, beatId: beat.id, type: { in: ['STREAM', 'LIKE', 'SAVE'] } } })
const beforeEvents = await prisma.engagementEvent.count({ where: { userId: user.id, beatId: beat.id } })
const before = await prisma.beat.findUnique({ where: { id: beat.id }, select: { streams: true, likes: true, saves: true } })

const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ baseURL: BASE })
  await login(context, process.env.WAT_PROFILE_AMELIE_EMAIL, process.env.WAT_PROFILE_AMELIE_PASSWORD)
  const page = await context.newPage()
  await page.goto('/')
  await page.waitForTimeout(500)

  // Six simultaneous STREAM requests for one user/beat.
  const streamPosts = await page.evaluate(async beatId => {
    return Promise.all(
      Array.from({ length: 6 }, () =>
        fetch('/api/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ beatId, type: 'STREAM' }),
        }).then(async r => { const text = await r.text(); let body; try { body = JSON.parse(text) } catch { body = text.slice(0, 200) } return { status: r.status, body } })
      )
    )
  }, beat.id)
  const afterStream = await prisma.beat.findUnique({ where: { id: beat.id }, select: { streams: true, likes: true, saves: true } })
  const streamRows = await prisma.engagementEvent.count({ where: { userId: user.id, beatId: beat.id, type: 'STREAM' } })

  // Six simultaneous LIKE requests for one user/beat (user has no prior LIKE).
  const likePosts = await page.evaluate(async beatId => {
    return Promise.all(
      Array.from({ length: 6 }, () =>
        fetch('/api/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ beatId, type: 'LIKE' }),
        }).then(async r => { const text = await r.text(); let body; try { body = JSON.parse(text) } catch { body = text.slice(0, 200) } return { status: r.status, body } })
      )
    )
  }, beat.id)
  const afterLike = await prisma.beat.findUnique({ where: { id: beat.id }, select: { streams: true, likes: true, saves: true } })
  const likeRows = await prisma.engagementEvent.count({ where: { userId: user.id, beatId: beat.id, type: 'LIKE' } })

  console.log(
    JSON.stringify(
      {
        beat: { id: beat.id, title: beat.title },
        before: { ...before, hisEvents: beforeEvents },
        streamPosts,
        streamResult: {
          streamsDelta: afterStream.streams - before.streams,
          streamRowsCreated: streamRows,
          duplicateResponses: streamPosts.filter(p => p.body.duplicate).length,
        },
        likePosts,
        likeResult: {
          likesDelta: afterLike.likes - before.likes,
          likeRowsCreated: likeRows,
          duplicateResponses: likePosts.filter(p => p.body.duplicate).length,
        },
      },
      null,
      2
    )
  )
} finally {
  await browser.close()
  await prisma.$disconnect()
}
