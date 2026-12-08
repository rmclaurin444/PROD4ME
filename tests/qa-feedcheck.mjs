import { Session } from './qa-harness.mjs'
const s = new Session()
try {
  await s.login('artist-a@resend.dev')
  const feed = await s.request('/api/feed')
  console.log('feed status:', feed.status)
  console.log('feed json:', JSON.stringify(feed.json).slice(0, 400))
} catch (e) {
  console.error('ERROR:', e.message)
}
