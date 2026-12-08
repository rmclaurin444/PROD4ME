import { Session } from './qa-harness.mjs'
const s = new Session()
const csrf = await s.request('/api/auth/csrf')
console.log('csrf status:', csrf.status, 'cookie names:', [...s.cookies.keys()].join(','))
const res = await fetch(`${process.env.QA_BASE ?? 'http://localhost:3001'}/api/auth/callback/credentials`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: s.header() },
  body: new URLSearchParams({ csrfToken: csrf.json.csrfToken, identifier: 'artist-a@resend.dev', password: 'qaPassword123!' }).toString(),
  redirect: 'manual',
})
console.log('callback status:', res.status)
console.log('location:', res.headers.get('location'))
console.log('set-cookie:', (res.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).join(' | '))
const text = await res.text()
console.log('body snippet:', text.slice(0, 200))
