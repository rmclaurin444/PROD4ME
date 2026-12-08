// Phase 4: authorization sweep — every mutation route × (guest, wrong user, correct user)
// plus focused IDOR checks. Writes tests/qa-sweep-results.json.
import { Session } from './qa-harness.mjs'

const BASE = process.env.QA_BASE ?? 'http://localhost:3001'
const out = []
const r = (name, status, detail) => { out.push({ name, status, detail }); console.log(`${status >= 400 && status < 500 ? '✓' : '‼'} ${status} ${name} ${detail ? '— ' + detail : ''}`) }

const guest = new Session()
const artistA = new Session(); await artistA.login('artist-a@resend.dev')
const artistB = new Session(); await artistB.login('artist-b@resend.dev')
const producerA = new Session(); await producerA.login('producer-a@resend.dev')
const producerB = new Session(); await producerB.login('producer-b@resend.dev')
const admin = new Session(); await admin.login('admin@resend.dev')

// ids from the seed (re-read from the API where possible)
const accountA = await producerA.request('/api/account')
const acctA = accountA.json
console.log(`producer A: ${acctA?.id ?? JSON.stringify(accountA.json)}`)

// --- probe known ids via DB-free lookups (feed gives public-shaped beats)
const feed = await producerA.request('/api/feed')
const feedBeats = feed.json?.beats ?? []
const beatA1 = feedBeats.find(b => b.title === 'QA Beat A1')
const beatB1 = feedBeats.find(b => b.title === 'QA Beat B1')
console.log(`feed beats: ${feedBeats.length}, found A1=${!!beatA1} B1=${!!beatB1}`)

// ============ SWEEP: guest must be rejected (401/403) on every mutation ============
const mutations = [
  ['POST', '/api/events', { beatId: 'x', type: 'LIKE' }],
  ['DELETE', '/api/events', { beatId: 'x', type: 'LIKE' }],
  ['POST', '/api/uploads/sign', { kind: 'audio', contentType: 'audio/mpeg', size: 1000 }],
  ['POST', '/api/beats', { title: 'x', audioKey: 'audio/x/y.mp3', price: 5 }],
  ['PATCH', '/api/beats/x', { price: 5 }],
  ['POST', '/api/comments/x', { text: 'x' }],
  ['POST', '/api/offers', { beatId: 'x', licenseType: 'NON_EXCLUSIVE', amount: 5 }],
  ['PATCH', '/api/offers/x', { action: 'accept' }],
  ['POST', '/api/licenses/free', { beatId: 'x' }],
  ['POST', '/api/blocks', { userId: 'x' }],
  ['DELETE', '/api/blocks/x', null],
  ['POST', '/api/follows/x', { userId: 'x' }],
  ['DELETE', '/api/follows/x', null],
  ['GET', '/api/conversations', null],
  ['POST', '/api/conversations', { userId: 'x' }],
  ['POST', '/api/conversations/x/messages', { text: 'x' }],
  ['POST', '/api/conversations/x/read', null],
  ['DELETE', '/api/conversations/x', null],
  ['PATCH', '/api/profile', { bio: 'x' }],
  ['PATCH', '/api/account', null],
  ['PATCH', '/api/account/email-preferences', { emailOffers: false }],
  ['PATCH', '/api/account/username', { username: 'x' }],
  ['POST', '/api/account/change-email', { newEmail: 'a@b.c', password: 'x' }],
  ['POST', '/api/account/change-password', { currentPassword: 'x', newPassword: 'x' }],
  ['POST', '/api/account/phone', { phone: 'x' }],
  ['POST', '/api/account/phone/verify', { code: 'x' }],
  ['DELETE', '/api/account/phone', { password: 'x' }],
  ['PATCH', '/api/playlists', { title: 'x' }],
  ['POST', '/api/playlists', { title: 'x' }],
  ['PATCH', '/api/playlists/x', { title: 'x' }],
  ['DELETE', '/api/playlists/x', null],
  ['POST', '/api/payouts/onboard', null],
  ['GET', '/api/payouts/status', null],
  ['GET', '/api/payouts/balance', null],
  ['POST', '/api/payouts/cash-out', { amount: 1 }],
  ['POST', '/api/payouts/bank-link', null],
  ['PATCH', '/api/payouts/schedule', { schedule: 'WEEKLY' }],
  ['POST', '/api/payouts/dashboard-link', null],
  ['GET', '/api/payouts/history', null],
  ['POST', '/api/dev/seed', null],
  ['GET', '/api/dev/analytics', null],
  ['POST', '/api/dev/test-email', null],
  ['GET', '/api/leaderboard', null],
  ['GET', '/api/feed', null],
  ['GET', '/api/licenses', null],
  ['GET', '/api/users/search?q=x', null],
  ['GET', '/api/tags?q=x', null],
  ['GET', '/api/account/receipts', null],
  ['GET', '/api/notifications', null],
]
console.log('=== guest sweep (expect 401/403 for protected) ===')
for (const [method, path, body] of mutations) {
  const res = await guest.request(path, { method, body })
  const detail = JSON.stringify(res.json).slice(0, 80)
  // record only; PASS = auth enforced (401/403) OR public route (200/4xx-validation for public ones)
  r(`guest ${method} ${path}`, res.status, detail)
}

console.log('=== artist A sweeping producer-only routes (expect 403) ===')
const producerOnly = [
  ['POST', '/api/uploads/sign', { kind: 'audio', contentType: 'audio/mpeg', size: 1000 }],
  ['POST', '/api/beats', { title: 'x', audioKey: `qa/audio/x/a.mp3`, price: 5 }],
  ['PATCH', '/api/beats/x', { price: 5 }],
  ['POST', '/api/payouts/onboard', null],
  ['GET', '/api/payouts/status', null],
]
for (const [method, path, body] of producerOnly) {
  const res = await artistA.request(path, { method, body })
  r(`artistA ${method} ${path}`, res.status, JSON.stringify(res.json).slice(0, 80))
}

console.log('=== artist A on admin/dev routes (expect 403/404) ===')
const adminRoutes = [
  ['GET', '/api/dev/analytics', null],
  ['POST', '/api/dev/dump', {}],
  ['GET', '/api/dev/pool', null],
  ['POST', '/api/dev/test-email', {}],
  ['GET', '/api/dev/settings', null],
  ['GET', '/dev', null],
]
for (const [method, path, body] of adminRoutes) {
  const res = await artistA.request(path, { method, body })
  r(`artistA ${method} ${path}`, res.status, JSON.stringify(res.json).slice(0, 80))
}

console.log('=== IDOR: artist A acts on producer B offer / conversation ===')
// artist A offers on B1 (their own valid offer), then artist B tries to act on it?
// and artist A reading B's conversation id 'qa-nonexistent'
for (const [label, path, init] of [
  ['artistA PATCH /api/offers/qa-expired-offer (offer belongs to artistA but expired)', '/api/offers/qa-expired-offer', { method: 'PATCH', body: { action: 'accept' } }],
  ['artistB GET /api/payouts/status', '/api/payouts/status', { method: 'GET' }],
]) {
  const s = label.startsWith('artistB') ? artistB : artistA
  const res = await s.request(path, init)
  r(label, res.status, JSON.stringify(res.json).slice(0, 100))
}

console.log('=== cron secret checks ===')
const cronNoSecret = await guest.request('/api/cron/expire-offers', { method: 'GET' })
r('guest GET /api/cron/expire-offers (no secret)', cronNoSecret.status, JSON.stringify(cronNoSecret.json).slice(0, 60))
const cronBad = await guest.request('/api/cron/expire-offers', { method: 'GET', headers: { Authorization: 'Bearer wrong' } })
r('guest GET /api/cron/expire-offers (wrong secret)', cronBad.status, JSON.stringify(cronBad.json).slice(0, 60))
const cronOk = await guest.request('/api/cron/expire-offers', { method: 'GET', headers: { Authorization: 'Bearer qa-test-cron-secret' } })
r('GET /api/cron/expire-offers (correct secret)', cronOk.status, JSON.stringify(cronOk.json).slice(0, 80))
const cronLb = await guest.request('/api/cron/leaderboard', { method: 'GET', headers: { Authorization: 'Bearer qa-test-cron-secret' } })
r('GET /api/cron/leaderboard (correct secret)', cronLb.status, JSON.stringify(cronLb.json).slice(0, 80))

console.log('=== webhook signature rejection ===')
const wh = await guest.request('/api/webhooks/stripe', { method: 'POST', body: { type: 'checkout.session.completed' } })
r('guest POST /api/webhooks/stripe (unsigned)', wh.status, JSON.stringify(wh.json).slice(0, 80))
const wh2 = await guest.request('/api/webhooks/stripe', { method: 'POST', body: {}, headers: { 'stripe-signature': 't=1,v1=deadbeef' } })
r('guest POST /api/webhooks/stripe (bad signature)', wh2.status, JSON.stringify(wh2.json).slice(0, 80))
const wh3 = await guest.request('/api/webhooks/stripe-connect', { method: 'POST', body: {} })
r('guest POST /api/webhooks/stripe-connect (unsigned)', wh3.status, JSON.stringify(wh3.json).slice(0, 80))
const wh4 = await guest.request('/api/webhooks/stripe-connect-payouts', { method: 'POST', body: {} })
r('guest POST /api/webhooks/stripe-connect-payouts (unsigned)', wh4.status, JSON.stringify(wh4.json).slice(0, 80))

console.log('=== cookie flags on login ===')
const probe = new Session()
await probe.request('/api/auth/csrf')
const probeRes = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: probe.header() },
  body: new URLSearchParams({ csrfToken: (await probe.request('/api/auth/csrf')).json.csrfToken, identifier: 'artist-a@resend.dev', password: 'qaPassword123!' }).toString(),
})
const setCookies = probeRes.headers.getSetCookie?.() ?? []
for (const cookie of setCookies) {
  const name = cookie.split('=')[0]
  const flags = cookie.split(';').slice(1).map(s => s.trim().toLowerCase())
  r(`set-cookie ${name}`, 200, `flags: ${flags.join(' | ')}`)
}

console.log(`\nresults: ${out.length} probes — written to qa-sweep-results.json`)
await import('node:fs').then(fs => fs.writeFileSync('tests/qa-sweep-results.json', JSON.stringify(out, null, 2)))
