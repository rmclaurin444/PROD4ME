import { Session } from './qa-harness.mjs'
const s = new Session()
const csrf = await s.request('/api/auth/csrf')
console.log('after csrf cookies:', [...s.cookies.keys()].join(','))
const res = await s.request('/api/auth/callback/credentials', {
  method: 'POST',
  form: { csrfToken: csrf.json.csrfToken, identifier: 'artist-a@resend.dev', password: 'qaPassword123!' },
})
console.log('callback status:', res.status, 'location:', res.headers.get('location'))
console.log('after callback cookies:', [...s.cookies.keys()].join(','))
const acct = await s.request('/api/account')
console.log('account:', acct.status, JSON.stringify(acct.json).slice(0, 120))
