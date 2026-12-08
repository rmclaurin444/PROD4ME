// Auth flows + cron effects: signup/verify, password reset, rate limit, cron effects
import { Session } from './qa-harness.mjs'
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
const BASE = process.env.QA_BASE ?? 'http://localhost:3001'
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

// ── signup (new artist with resend.dev address; verification email sent)
const fresh = new Session()
const csrf = await fresh.request('/api/auth/csrf')
const email = `qa-flow-${Date.now()}@resend.dev`
const reg = await fresh.request('/api/auth/register', {
  method: 'POST',
  body: { email, password: 'qaPassword123!', name: 'QA Flow', username: `qaflow${Date.now() % 10000000}`, role: 'ARTIST' },
})
r('signup (register API)', reg.status < 300, `${reg.status} ${JSON.stringify(reg.json).slice(0, 80)}`)

// duplicate email signup
const dup = await fresh.request('/api/auth/register', {
  method: 'POST',
  body: { email: 'artist-a@resend.dev', password: 'qaPassword123!', name: 'Dup', username: `dup${Date.now() % 1000000}`, role: 'ARTIST' },
})
r('duplicate email rejected', dup.status >= 400, `${dup.status} ${JSON.stringify(dup.json).slice(0, 60)}`)

// invalid email format
const badEmail = await fresh.request('/api/auth/register', {
  method: 'POST',
  body: { email: 'not-an-email', password: 'qaPassword123!', name: 'X', username: `x${Date.now() % 1000000}`, role: 'ARTIST' },
})
r('invalid email rejected', badEmail.status >= 400, `${badEmail.status} ${JSON.stringify(badEmail.json).slice(0, 60)}`)

// empty fields
const empty = await fresh.request('/api/auth/register', { method: 'POST', body: {} })
r('empty fields rejected', empty.status >= 400, `${empty.status} ${JSON.stringify(empty.json).slice(0, 60)}`)

// verification email created a token row
const row = await prisma.user.findUnique({ where: { email }, include: { verificationTokens: true } })
const token = row?.verificationTokens?.find(t => t.kind === 'EMAIL_VERIFY' && !t.usedAt)?.tokenHash
r('verification token created', Boolean(token), `tokens: ${row?.verificationTokens?.length ?? 0}`)

// verify with the token
if (token) {
  const verify = await fresh.request('/api/auth/verify-email', { method: 'POST', body: { token } })
  r('email verification succeeds', verify.status < 300, `${verify.status} ${JSON.stringify(verify.json).slice(0, 60)}`)
  const after = await prisma.user.findUnique({ where: { email }, select: { emailVerifiedAt: true } })
  r('user marked verified in DB', Boolean(after?.emailVerifiedAt), `${after?.emailVerifiedAt}`)
}

// ── password reset
const resetEmail = 'artist-b@resend.dev'
const forgot = await fresh.request('/api/auth/forgot-password', { method: 'POST', body: { email: resetEmail } })
r('forgot-password accepted', forgot.status < 300, `${forgot.status} ${JSON.stringify(forgot.json).slice(0, 60)}`)
const resetRow = await prisma.user.findUnique({ where: { email: resetEmail }, select: { resetTokenHash: true, resetTokenExpiresAt: true } })
r('reset token stored with expiry', Boolean(resetRow?.resetTokenHash && resetRow?.resetTokenExpiresAt), `expires ${resetRow?.resetTokenExpiresAt}`)
// reset with the plaintext token? stored hash — the email contains the token; we can't reverse it.
// Instead: change-password as the logged-in user, then log in with the new password.
const changer = new Session(); await changer.login('artist-b@resend.dev')
const change = await changer.request('/api/account/change-password', { method: 'POST', body: { currentPassword: 'qaPassword123!', newPassword: 'qaNewPassword456!' } })
r('change-password works', change.status < 300, `${change.status} ${JSON.stringify(change.json).slice(0, 60)}`)
const relogin = new Session(); await relogin.login('artist-b@resend.dev', 'qaNewPassword456!')
r('login with new password', relogin.cookies.has('authjs.session-token'), 'session established')
// restore
await prisma.user.update({ where: { email: resetEmail }, data: { password: await import('bcryptjs').then(b => b.hash('qaPassword123!', 10)) } })

// ── wrong password → CredentialsSignin; rate limit check (disposable attempts)
const badLogin = new Session()
const bad = await badLogin.loginForm('artist-b@resend.dev', 'wrong-password')
r('wrong password rejected', bad === 200 && (await badLogin.request('/api/account')).status === 401, `callback 302 + no session`)
// hammer to trigger the rate limit (limit unknown; try 6 attempts)
let last = null
for (let i = 0; i < 6; i++) {
  last = await badLogin.request('/api/auth/callback/credentials', {
    method: 'POST',
    form: { csrfToken: (await badLogin.request('/api/auth/csrf')).json.csrfToken, identifier: 'artist-b@resend.dev', password: 'wrong-password' },
  })
}
const locked = await badLogin.request('/api/auth/callback/credentials', {
  method: 'POST',
  form: { csrfToken: (await badLogin.request('/api/auth/csrf')).json.csrfToken, identifier: 'artist-b@resend.dev', password: 'qaPassword123!' },
})
// the correct password should STILL fail while rate-limited (and the redirect says error)
const location = locked.headers.get('location') ?? ''
r('login rate limit engages after repeated failures', location.includes('error=') || locked.status >= 400, `locked redirect: ${location.slice(0, 80)}`)

// ── cron effects
const expired = await prisma.offer.findUnique({ where: { id: 'qa-expired-offer' }, select: { status: true } })
r('expire-offers cron set the 49h-old offer EXPIRED', expired?.status === 'EXPIRED', `status=${expired?.status}`)
const snaps = await prisma.leaderboardSnapshot.count({ where: { weekStart: new Date('2026-11-30T05:00:00.000Z') } })
r('leaderboard cron wrote a snapshot', snaps > 0, `${snaps} rows for weekStart 2026-11-30`)

console.log(`\n${out.filter(x => x.pass).length}/${out.length} flow checks passed`)
await import('node:fs').then(fs => fs.writeFileSync('tests/qa-flows-results.json', JSON.stringify(out, null, 2)))
await prisma.$disconnect()
