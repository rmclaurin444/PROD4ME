// Auth flows part 2: verification with a crafted token, rate limit, cron effects
import { Session } from './qa-harness.mjs'
import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
const BASE = process.env.QA_BASE ?? 'http://localhost:3001'
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }
const sha = t => createHash('sha256').update(t).digest('hex')

// ── email verification with a token we mint ourselves (same scheme as lib/verification-token.ts)
const target = await prisma.user.findUnique({ where: { email: 'qa-flow-1796@resend.dev' } }).catch(() => null)
const email = target?.email ?? `qa-flow2-${Date.now()}@resend.dev`
const user = target ?? (await prisma.user.create({
  data: { email, password: bcrypt.hashSync('qaPassword123!', 10), name: 'QA Flow 2', username: `qaflow2${Date.now() % 10000000}`, role: 'ARTIST' },
}))
const rawToken = 'qa-verify-token-' + crypto.randomUUID()
await prisma.verificationToken.deleteMany({ where: { userId: user.id, kind: 'EMAIL_VERIFY' } })
await prisma.verificationToken.create({
  data: { userId: user.id, kind: 'EMAIL_VERIFY', tokenHash: sha(rawToken), expiresAt: new Date(Date.now() + 3600_000), target: user.email },
})
const fresh = new Session()
await fresh.login(email)
const verify = await fresh.request('/api/auth/verify-email', { method: 'POST', body: { token: rawToken } })
r('email verification succeeds with valid token', verify.status < 300, `${verify.status} ${JSON.stringify(verify.json).slice(0, 80)}`)
const after = await prisma.user.findUnique({ where: { email: user.email }, select: { emailVerifiedAt: true } })
r('user marked verified in DB', Boolean(after?.emailVerifiedAt), `${after?.emailVerifiedAt}`)
const reuse = await fresh.request('/api/auth/verify-email', { method: 'POST', body: { token: rawToken } })
r('verification token single-use', reuse.status >= 400, `${reuse.status} ${JSON.stringify(reuse.json).slice(0, 60)}`)
const stale = await fresh.request('/api/auth/verify-email', { method: 'POST', body: { token: 'garbage-token' } })
r('garbage token rejected', stale.status >= 400, `${stale.status}`)

// ── rate limit: hammer login failures, then the correct password should still fail
const s = new Session()
let lastLoc = ''
for (let i = 0; i < 7; i++) {
  const csrf = await s.request('/api/auth/csrf')
  const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: s.header() },
    body: new URLSearchParams({ csrfToken: csrf.json.csrfToken, identifier: 'artist-a@resend.dev', password: 'wrong-password' }).toString(),
    redirect: 'manual',
  })
  s.ingest(res)
  lastLoc = res.headers.get('location') ?? ''
}
// correct password while rate-limited (limit is per-identifier; window unknown)
const correct = await s.request('/api/auth/callback/credentials', {
  method: 'POST',
  form: { csrfToken: (await s.request('/api/auth/csrf')).json.csrfToken, identifier: 'artist-a@resend.dev', password: 'qaPassword123!' },
})
const stillOut = (await s.request('/api/account')).status === 401
r('rate limit blocks even correct password after 7 failures', lastLoc.includes('error=') && stillOut, `last redirect: ${lastLoc.slice(0, 70)}; account=${stillOut ? '401 (locked)' : '200 (not locked)'}`)
if (!stillOut) {
  // cleanup: log out by clearing session? Just note not locked.
  console.log('  (note: rate limit did not engage within 7 attempts — record window/limit)')
}

// ── cron effects (re-check)
const expired = await prisma.offer.findUnique({ where: { id: 'qa-expired-offer' }, select: { status: true } })
r('expire-offers cron set the 49h-old offer EXPIRED', expired?.status === 'EXPIRED', `status=${expired?.status}`)
const snaps = await prisma.leaderboardSnapshot.count({ where: { weekStart: new Date('2026-11-30T05:00:00.000Z') } })
r('leaderboard cron wrote a snapshot', snaps > 0, `${snaps} rows for weekStart 2026-11-30`)

console.log(`\n${out.filter(x => x.pass).length}/${out.length} flow-2 checks passed`)
await import('node:fs').then(fs => fs.writeFileSync('tests/qa-flows2-results.json', JSON.stringify(out, null, 2)))
await prisma.$disconnect()
