// QA seed: test users + minimal beat/offer data directly in the TEST database.
// Run: node --env-file=.env.qa tests/seed-test-users.mjs
// Users get emails under resend.dev (Resend test address) — never real people.
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()
const PASSWORD = 'qaPassword123!'
const hash = await bcrypt.hash(PASSWORD, 10)

const USERS = [
  { email: 'artist-a@resend.dev', name: 'Artist A', username: 'artist_a', role: 'ARTIST' },
  { email: 'artist-b@resend.dev', name: 'Artist B', username: 'artist_b', role: 'ARTIST' },
  { email: 'producer-a@resend.dev', name: 'Producer A', username: 'producer_a', role: 'PRODUCER' },
  { email: 'producer-b@resend.dev', name: 'Producer B', username: 'producer_b', role: 'PRODUCER' },
  { email: 'admin@resend.dev', name: 'Admin', username: 'qa_admin', role: 'PRODUCER' },
]

const created = {}
for (const u of USERS) {
  const user = await prisma.user.upsert({
    where: { email: u.email },
    update: { password: hash, emailVerifiedAt: new Date(), role: u.role, name: u.name, username: u.username },
    create: { email: u.email, password: hash, name: u.name, username: u.username, role: u.role, emailVerifiedAt: new Date() },
  })
  created[u.email] = user
  console.log(`user: ${u.email} (${u.role}) id=${user.id}`)
}

// Admin emails list (ADMIN_EMAILS) must include the admin's email — recorded for .env.qa
// Producer A gets two beats with qa/ prefixed keys (objects NOT uploaded — audio will 404, fine for API tests)
const pa = created['producer-a@resend.dev']
const pb = created['producer-b@resend.dev']
const beatDefs = [
  { title: 'QA Beat A1', audioKey: `qa/audio/${pa.id}/a1.mp3`, price: 1000, producerId: pa.id },
  { title: 'QA Beat A2', audioKey: `qa/audio/${pa.id}/a2.mp3`, price: 0, producerId: pa.id },
  { title: 'QA Beat B1', audioKey: `qa/audio/${pb.id}/b1.mp3`, price: 2000, producerId: pb.id },
]
const beats = {}
for (const def of beatDefs) {
  const existing = await prisma.beat.findFirst({ where: { title: def.title } })
  const beat = existing ?? (await prisma.beat.create({
    data: { ...def, durationSec: 100, peaks: [0.1, 0.5, 1] },
  }))
  beats[def.title] = beat
  console.log(`beat: ${def.title} id=${beat.id} (producer ${def.producerId.slice(0, 8)})`)
}

// Expired offer for the expire-cron test (Producer A offers on QA Beat B1 by Artist A)
const artistA = created['artist-a@resend.dev']
const offer = await prisma.offer.upsert({
  where: { id: 'qa-expired-offer' },
  update: { createdAt: new Date(Date.now() - 49 * 3600 * 1000), expiresAt: new Date(Date.now() - 3600 * 1000), status: 'PENDING' },
  create: {
    id: 'qa-expired-offer',
    beatId: beats['QA Beat B1'].id,
    artistId: artistA.id,
    producerId: pb.id,
    licenseType: 'NON_EXCLUSIVE',
    listingPriceCents: 2000,
    amountCents: 1500,
    agreedAmountCents: 1500,
    message: 'QA expired offer',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 49 * 3600 * 1000),
    expiresAt: new Date(Date.now() - 3600 * 1000),
  },
})
console.log(`offer: qa-expired-offer id=${offer.id} (49h old, PENDING)`)

console.log(`\nPassword for ALL test users: ${PASSWORD}`)
console.log('Record ADMIN_EMAILS=admin@resend.dev and these credentials in .env.qa')
await prisma.$disconnect()
