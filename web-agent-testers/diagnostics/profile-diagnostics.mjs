// Profile API, storage and UI cross-check harness for the local profile round.
// Creates only its own `watprofile.diag.*` accounts and cleans up after itself.
// Writes web-agent-testers/diagnostics/profile-results.json.
// Run: node --env-file=.env web-agent-testers/diagnostics/profile-diagnostics.mjs

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('C:/Users/premi/.web-agent-testers/node_modules/playwright')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const { S3Client, HeadObjectCommand } = require('@aws-sdk/client-s3')

const BASE = 'http://localhost:3100'
const prisma = new PrismaClient()
const s3 = new S3Client({
  region: 'auto',
  endpoint: 'http://localhost:9000',
  forcePathStyle: true,
  credentials: { accessKeyId: 'minioadmin', secretAccessKey: 'minioadmin' },
})
const results = { startedAt: new Date().toISOString(), base: BASE, checks: [] }
function check(name, pass, detail) {
  results.checks.push({ name, pass: Boolean(pass), detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`)
}
const png = fs.readFileSync(path.join(process.cwd(), 'web-agent-testers', 'fixtures', 'avatar-square.png'))

async function headStatus(key) {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: 'prod4me-public', Key: key }))
    return 200
  } catch (e) {
    return e?.$metadata?.httpStatusCode ?? 0
  }
}

async function login(browser, email, password) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  const button = page.getByRole('button', { name: /sign in|log in/i })
  await button.waitFor({ timeout: 60000 })
  await page.waitForTimeout(900)
  await page.getByLabel(/email|username|phone/i).first().fill(email)
  await page.getByLabel(/password/i).first().fill(password)
  await button.click({ timeout: 30000 })
  await page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 30000 })
  await page.waitForTimeout(600)
  return { context, page }
}

async function uploadPng(context, kind = 'avatar') {
  const sign = await context.request.post(`${BASE}/api/uploads/sign`, {
    data: { kind, contentType: 'image/png', size: png.length },
  })
  const signBody = await sign.json()
  if (!sign.ok()) return { ok: false, status: sign.status(), body: signBody }
  const put = await context.request.put(signBody.uploadUrl, {
    headers: { 'Content-Type': 'image/png' },
    data: png,
  })
  return { ok: put.ok(), status: put.status(), key: signBody.key }
}

async function main() {
  const password = 'password123'
  const hash = await bcrypt.hash(password, 4)
  await prisma.user.deleteMany({ where: { email: { startsWith: 'watprofile.diag.' } } })
  const a = await prisma.user.create({
    data: {
      email: 'watprofile.diag.a@example.com',
      username: 'watp_diag_a',
      name: 'Diag A',
      role: 'ARTIST',
      password: hash,
      emailVerifiedAt: new Date(),
      bio: 'Diag A initial',
      theme: 'acid',
    },
  })
  const b = await prisma.user.create({
    data: {
      email: 'watprofile.diag.b@example.com',
      username: 'watp_diag_b',
      name: 'Diag B',
      role: 'PRODUCER',
      password: hash,
      emailVerifiedAt: new Date(),
      bio: 'Diag B initial',
      theme: 'coral',
    },
  })

  const browser = await chromium.launch()
  const unauth = await browser.newContext()
  const { context: ctxA, page: pageA } = await login(browser, a.email, password)
  const { context: ctxB, page: pageB } = await login(browser, b.email, password)

  // 1. Unauthenticated profile update rejected
  {
    const r = await unauth.request.patch(`${BASE}/api/profile`, { data: { bio: 'hacked' } })
    check('unauthenticated PATCH /api/profile -> 401', r.status() === 401, r.status())
  }

  // 2. Validation
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { bio: 'x'.repeat(501) } })
    check('bio 501 chars rejected -> 400', r.status() === 400, { status: r.status(), body: await r.text() })
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { bio: 'x'.repeat(500) } })
    const db = await prisma.user.findUnique({ where: { id: a.id }, select: { bio: true } })
    check('bio exactly 500 chars accepted', r.ok() && db.bio.length === 500, { status: r.status(), len: db.bio.length })
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { theme: '' } })
    check('empty theme rejected -> 400', r.status() === 400, r.status())
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { theme: 'z'.repeat(201) } })
    check('theme >200 chars rejected -> 400', r.status() === 400, r.status())
  }

  // 3. Upload rules
  {
    const r = await ctxA.request.post(`${BASE}/api/uploads/sign`, {
      data: { kind: 'avatar', contentType: 'text/plain', size: 10 },
    })
    check('unsupported upload content type rejected -> 400', r.status() === 400, r.status())
  }
  {
    const r = await ctxA.request.post(`${BASE}/api/uploads/sign`, {
      data: { kind: 'avatar', contentType: 'image/png', size: 5 * 1024 * 1024 + 1 },
    })
    check('avatar over 5MB rejected -> 400', r.status() === 400, r.status())
  }

  // 4. Upload + save + replace cleanup + ownership
  let key1 = ''
  let key2 = ''
  {
    const up1 = await uploadPng(ctxA, 'avatar')
    check('avatar presign + PUT works', up1.ok, up1)
    key1 = up1.key
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { bio: 'Diag A saved bio', theme: 'cyan', avatar: key1 } })
    const body = await r.json().catch(() => ({}))
    check('PATCH profile with own avatar key succeeds', r.ok() && body.user?.avatar === key1, { status: r.status(), body })
  }
  {
    const up2 = await uploadPng(ctxA, 'avatar')
    key2 = up2.key
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { avatar: key2 } })
    check('replacement avatar saves', r.ok(), r.status())
    const oldStatus = await headStatus(key1)
    const newStatus = await headStatus(key2)
    check('replaced avatar object deleted from local storage', oldStatus === 404 && newStatus === 200, { oldStatus, newStatus })
  }
  {
    const upB = await uploadPng(ctxB, 'avatar')
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { avatar: upB.key } })
    const db = await prisma.user.findUnique({ where: { id: a.id }, select: { avatar: true } })
    check('cannot save another user avatar key -> 400', r.status() === 400 && db.avatar === key2, { status: r.status(), body: await r.text() })
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, {
      data: { avatar: `avatars/${a.id}/does-not-exist.png` },
    })
    check('nonexistent own avatar key rejected -> 400', r.status() === 400, { status: r.status(), body: await r.text() })
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/profile`, { data: { bio: 'Diag A restored' } })
    check('restore diag bio works', r.ok(), r.status())
  }

  // 5. Username validation + rename + old username
  {
    const r = await ctxA.request.patch(`${BASE}/api/account/username`, { data: { username: 'X' } })
    check('invalid username rejected -> 400', r.status() === 400, r.status())
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/account/username`, { data: { username: 'watp_diag_b' } })
    check('taken username rejected -> 400', r.status() === 400, { status: r.status(), body: await r.text() })
  }
  {
    const r = await ctxA.request.patch(`${BASE}/api/account/username`, { data: { username: 'watp_diag_a_new' } })
    check('valid username rename succeeds', r.ok(), r.status())
    const newGet = await ctxB.request.get(`${BASE}/api/users/watp_diag_a_new`)
    const oldGet = await ctxB.request.get(`${BASE}/api/users/watp_diag_a`)
    check('new username profile loads and old username 404s', newGet.status() === 200 && oldGet.status() === 404, { newStatus: newGet.status(), oldStatus: oldGet.status() })
    const back = await ctxA.request.patch(`${BASE}/api/account/username`, { data: { username: 'watp_diag_a' } })
    check('rename back succeeds', back.ok(), back.status())
  }

  // 6. Follow self and private field exposure
  {
    const r = await ctxA.request.post(`${BASE}/api/follows/${a.id}`, { data: {} })
    check('self-follow rejected -> 400', r.status() === 400, r.status())
  }
  {
    const r = await ctxB.request.get(`${BASE}/api/users/watp_diag_a`)
    const body = await r.json()
    const keys = Object.keys(body.user ?? {})
    const leaked = ['email', 'password', 'phone', 'emailVerifiedAt', 'pendingEmail'].filter((k) => keys.includes(k))
    check('public profile API exposes no private fields', r.ok() && leaked.length === 0, { keys })
    check('public profile API avatarUrl resolves to local storage host', typeof body.user?.avatarUrl === 'string' && body.user.avatarUrl.startsWith('http://localhost:9000/prod4me-public/avatars/'), body.user?.avatarUrl)
  }

  // 7. Visitor profile theme rendering: seed target watt_nadia has theme coral.
  {
    const target = await prisma.user.findUnique({ where: { username: 'watt_nadia' }, select: { theme: true } })
    const api = await ctxB.request.get(`${BASE}/api/users/watt_nadia`)
    const apiBody = await api.json()
    await pageB.goto(`${BASE}/?user=watt_nadia`, { waitUntil: 'domcontentloaded' })
    await pageB.getByText(/Producer target for Nadia/i).waitFor({ timeout: 15000 })
    const badgeBg = await pageB.locator('span.inline-block.rounded-full', { hasText: 'Producer' }).first().evaluate((el) => getComputedStyle(el).backgroundColor)
    const expected = 'rgb(255, 127, 102)'
    check(
      'visitor profile uses the owner saved theme accent',
      badgeBg === expected,
      { storedTheme: target?.theme, apiTheme: apiBody.user?.theme, expectedCoral: expected, badgeBg }
    )
  }

  // 8. Browser console/network errors on target profile + open own edit modal
  {
    const errors = []
    pageA.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
    await pageA.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' })
    await pageA.waitForTimeout(1500)
    // Open own profile via nav
    const profileNav = pageA.getByRole('button', { name: /profile$/i }).first()
    if (await profileNav.count()) await profileNav.click()
    await pageA.waitForTimeout(1000)
    const editBtn = pageA.getByRole('button', { name: /Edit Profile/i }).first()
    let modalVisible = false
    if (await editBtn.count()) {
      await editBtn.click()
      modalVisible = await pageA.getByRole('heading', { name: 'Edit Profile' }).isVisible().catch(() => false)
    }
    check('owner profile Edit Profile opens from nav', modalVisible, { errors })
  }

  results.completedAt = new Date().toISOString()
  const out = path.join(process.cwd(), 'web-agent-testers', 'diagnostics', 'profile-results.json')
  fs.writeFileSync(out, JSON.stringify(results, null, 2))
  console.log(`wrote ${out}`)

  await browser.close()
  await prisma.user.deleteMany({ where: { email: { startsWith: 'watprofile.diag.' } } })
  await prisma.$disconnect()
}

main().catch(async (e) => {
  console.error('profile diagnostics failed:', e)
  try { await prisma.user.deleteMany({ where: { email: { startsWith: 'watprofile.diag.' } } }) } catch {}
  await prisma.$disconnect().catch(() => {})
  process.exit(1)
})
