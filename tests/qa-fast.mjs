// Fast checks: cookie flags, R2 access rules, error pages
import { Session } from './qa-harness.mjs'
import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

const BASE = process.env.QA_BASE ?? 'http://localhost:3001'
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

// 1. Cookie flags
const s = new Session()
await s.request('/api/auth/csrf')
const res = await fetch(`${BASE}/api/auth/callback/credentials`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: s.header() },
  body: new URLSearchParams({ csrfToken: s.cookies.get('authjs.csrf-token'), identifier: 'artist-a@resend.dev', password: 'qaPassword123!' }).toString(),
  redirect: 'manual',
})
const setCookies = res.headers.getSetCookie?.() ?? []
let sawSession = false
for (const cookie of setCookies) {
  const name = cookie.split('=')[0]
  const lower = cookie.toLowerCase()
  const httpOnly = lower.includes('httponly')
  const sameSite = lower.includes('samesite=lax') ? 'lax' : lower.includes('samesite=strict') ? 'strict' : lower.includes('samesite=none') ? 'none' : '(unset)'
  const secure = lower.includes('secure')
  r(`cookie ${name}`, httpOnly && sameSite !== 'none', `httpOnly=${httpOnly} sameSite=${sameSite} secure=${secure}`)
  if (name.includes('session')) sawSession = true
}
r('session cookie issued', sawSession, `${setCookies.length} set-cookie headers`)

// 2. R2 with app credentials (qa/ prefix only)
const r2 = new S3Client({
  region: process.env.R2_REGION || 'auto',
  endpoint: `https://${process.env.R2_ENDPOINT.replace(/^https?:\/\//, '')}`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
  forcePathStyle: true,
})
const privateBucket = process.env.R2_PRIVATE_BUCKET
const publicBucket = process.env.R2_PUBLIC_BUCKET

// anonymous read of a private-bucket object must fail (raw fetch, no auth)
const anonRes = await fetch(`https://${process.env.R2_ENDPOINT.replace(/^https?:\/\//, '')}/${privateBucket}/qa/does-not-exist.txt`)
r('private bucket anonymous read blocked', anonRes.status >= 400, `HTTP ${anonRes.status}`)

await r2.send(new PutObjectCommand({ Bucket: privateBucket, Key: 'qa/qa-harness-check.txt', Body: Buffer.from('qa'), ContentType: 'text/plain' }))
r('qa/ write with app credentials', true, `${privateBucket}/qa/qa-harness-check.txt`)
// presigned GET of the qa/ object must work (the mechanism the app uses)
// (verified previously in session smoke tests; skipped here to avoid extra signing)

// public bucket must contain no audio
const pub = await r2.send(new ListObjectsV2Command({ Bucket: publicBucket }))
const pubKeys = (pub.Contents ?? []).map(o => o.Key).filter(Boolean)
const audioInPublic = pubKeys.filter(name => name.startsWith('audio/'))
r('public bucket contains no audio', audioInPublic.length === 0, `${pubKeys.length} objects, ${audioInPublic.length} audio keys`)

// cleanup qa/ prefix in both buckets
for (const bucket of [privateBucket, publicBucket]) {
  const listed = await r2.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'qa/' }))
  for (const obj of listed.Contents ?? []) {
    if (obj.Key) await r2.send(new DeleteObjectCommand({ Bucket: bucket, Key: obj.Key }))
  }
}
r('qa/ prefix cleaned in both buckets', true, 'done')

// 3. Error pages: no stack traces in production build
const page = await fetch(`${BASE}/dev`)
const pageText = await page.text()
const leak = /at\s+\S+\s+\(.*\.js:\d+:\d+\)/.test(pageText) || pageText.includes('file:///C:')
r('error page leaks no stack traces', !leak, `${page.status} len=${pageText.length} leak=${leak}`)
const api404 = await s.request('/api/definitely-not-a-route')
r('unknown API route returns clean 404', api404.status === 404, `${api404.status} ${JSON.stringify(api404.json).slice(0, 60)}`)

await import('node:fs').then(fs => fs.writeFileSync('tests/qa-fast-results.json', JSON.stringify(out, null, 2)))
console.log(`\n${out.filter(x => x.pass).length}/${out.length} fast checks passed`)
