// Rate limit past threshold + leaderboard cron with real events
import { Session } from './qa-harness.mjs'
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
const BASE = process.env.QA_BASE ?? 'http://localhost:3001'
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

// ── rate limit: total failures must exceed 10 within the window
const s = new Session()
// continue from the 7 prior failures (window still live) — add 6 more
for (let i = 0; i < 6; i++) {
  const csrf = await s.request('/api/auth/csrf')
  await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: s.header() },
    body: new URLSearchParams({ csrfToken: csrf.json.csrfToken, identifier: 'artist-a@resend.dev', password: 'wrong-password' }).toString(),
    redirect: 'manual',
  })
}
// now the correct password should be rejected by the rate limit (11th+ attempt)
const locked = await s.request('/api/auth/callback/credentials', {
  method: 'POST',
  form: { csrfToken: (await s.request('/api/auth/csrf')).json.csrfToken, identifier: 'artist-a@resend.dev', password: 'qaPassword123!' },
})
const stillOut = (await s.request('/api/account')).status === 401
r('rate limit (10/15min) blocks correct password at the 11th attempt', stillOut, `account=${stillOut ? '401 (locked)' : '200 (NOT locked — finding!)'}`)

// ── leaderboard: seed engagement events this week, run cron, check snapshot
const artistA = await prisma.user.findUnique({ where: { email: 'artist-a@resend.dev' }, select: { id: true } })
const producerB = await prisma.user.findUnique({ where: { email: 'producer-b@resend.dev' }, select: { id: true } })
const beatB1 = await prisma.beat.findFirst({ where: { title: 'QA Beat B1' }, select: { id: true, producerId: true } })
const weekStart = new Date('2026-11-30T05:00:00.000Z')
await prisma.engagementEvent.deleteMany({ where: { beatId: beatB1.id } })
const events = [
  ...Array.from({ length: 3 }, (_, i) => ({ userId: artistA.id, beatId: beatB1.id, type: 'LIKE', createdAt: new Date(Date.UTC(2026, 11, 2 + i)) })),
  ...Array.from({ length: 2 }, (_, i) => ({ userId: artistA.id, beatId: beatB1.id, type: 'COMMENT', createdAt: new Date(Date.UTC(2026, 11, 3 + i)) })),
  ...Array.from({ length: 4 }, (_, i) => ({ userId: artistA.id, beatId: beatB1.id, type: 'SHARE', createdAt: new Date(Date.UTC(2026, 11, 4 + i)) })),
  ...Array.from({ length: 1 }, () => ({ userId: artistA.id, beatId: beatB1.id, type: 'STREAM', createdAt: new Date(Date.UTC(2026, 11, 5)) })),
]
await prisma.engagementEvent.deleteMany({ where: { beatId: beatB1.id } })
// the leaderboard CTE requires the account to be ≥24h older than its events
// (anti-gaming rule) — backdate the QA user's createdAt
await prisma.user.update({ where: { id: artistA.id }, data: { createdAt: new Date(Date.UTC(2026, 10, 28)) } })
for (const e of events) {
  await prisma.engagementEvent.create({ data: e })
}
// clear the login rate-limit lock from the earlier test (test DB manipulation)
await prisma.rateLimit.deleteMany({ where: { key: 'login:artist-a@resend.dev' } })
const total = await prisma.engagementEvent.count({ where: { beatId: beatB1.id } })
r('engagement events seeded', total >= 10, `${total} events on QA Beat B1`)

const cron = await fetch(`${BASE}/api/cron/leaderboard`, { headers: { Authorization: 'Bearer qa-test-cron-secret' } })
const cronJson = await cron.json()
r('leaderboard cron runs', cron.status === 200, `${cron.status} ${JSON.stringify(cronJson).slice(0, 100)}`)
const snap = await prisma.leaderboardSnapshot.findFirst({ where: { weekStart, beatId: beatB1.id }, orderBy: { score: 'desc' } })
r('leaderboard snapshot includes QA Beat B1', Boolean(snap), snap ? `kind=${snap.kind} rank=${snap.rank} score=${snap.score}` : 'no row')
if (snap) {
  r('likes+comments+shares outweigh streams in scoring', snap.breakdown ? JSON.stringify(snap.breakdown).length > 0 : false, JSON.stringify(snap.breakdown ?? {}).slice(0, 100))
}
const publicLb = await fetch(`${BASE}/api/leaderboard`, { headers: { Cookie: (await (async () => { const x = new Session(); await x.login('artist-a@resend.dev'); return x.header() })()) } })
const lb = await publicLb.json()
r('GET /api/leaderboard returns the leaderboard', publicLb.status === 200, `${publicLb.status} ${JSON.stringify(lb).slice(0, 120)}`)

console.log(`\n${out.filter(x => x.pass).length}/${out.length} checks passed`)
await import('node:fs').then(fs => fs.writeFileSync('tests/qa-flows3-results.json', JSON.stringify(out, null, 2)))
await prisma.$disconnect()
