// Fix-ups: onboard producer A for real (test mode), activate payouts, rerun blocked tests
import { Session } from './qa-harness.mjs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

const artistA = new Session(); await artistA.login('artist-a@resend.dev')
const producerA = new Session(); await producerA.login('producer-a@resend.dev')

// 1. real onboard (test mode) — re-verifies the losses_collector fix locally
const onboard = await producerA.request('/api/payouts/onboard', { method: 'POST' })
r('payouts onboard (test mode)', onboard.status < 300 && typeof onboard.json?.url === 'string', `${onboard.status} ${JSON.stringify(onboard.json).slice(0, 120)}`)

// 2. force payouts ACTIVE in the test DB (the link was created; onboarding completion isn't needed for session creation)
const row = await prisma.user.findUnique({ where: { email: 'producer-a@resend.dev' }, select: { id: true, stripeAccountId: true } })
if (row?.stripeAccountId) {
  await prisma.user.update({ where: { id: row.id }, data: { payoutsStatus: 'ACTIVE' } })
  r('producer A payouts forced ACTIVE in test DB', true, row.stripeAccountId)
} else {
  r('producer A has no account after onboard', false, JSON.stringify(row))
}

// 3. offer price rule against a payouts-ACTIVE producer's beat (listing $10 → offer $99,999)
const feed = await artistA.request('/api/feed')
const beatA1 = (feed.json?.beats ?? []).find(b => b.title === 'QA Beat A1')
if (beatA1) {
  const tooHigh = await artistA.request('/api/offers', { method: 'POST', body: { beatId: beatA1.id, licenseType: 'NON_EXCLUSIVE', amount: 99999 } })
  const body = JSON.stringify(tooHigh.json)
  const priceRule = /exceed|above|listing|higher/i.test(body)
  r('offer above listing price rejected for the right reason', tooHigh.status >= 400 && priceRule, `${tooHigh.status} ${body.slice(0, 90)}`)

  // valid offer then owner accept
  const offer = await artistA.request('/api/offers', { method: 'POST', body: { beatId: beatA1.id, licenseType: 'NON_EXCLUSIVE', amount: 900, message: 'QA valid' } })
  const offerId = offer.json?.id ?? offer.json?.offer?.id
  r('valid offer created', offer.status < 300, `${offer.status} id=${offerId}`)
  if (offerId) {
    const decline = await producerA.request(`/api/offers/${offerId}`, { method: 'PATCH', body: { action: 'decline' } })
    r('producer declines own offer', decline.status < 300, `${decline.status} ${JSON.stringify(decline.json).slice(0, 60)}`)
  }

  // checkout session creation (embedded) — records what Stripe says about the fresh account
  const checkout = await artistA.request('/api/checkout', { method: 'POST', body: { beatId: beatA1.id, licenseType: 'NON_EXCLUSIVE' } })
  r('checkout session created (embedded client_secret)', checkout.status < 300 && !!checkout.json?.client_secret, `${checkout.status} ${JSON.stringify(checkout.json).slice(0, 120)}`)
}

// 4. conversation with the real id from search
const search = await artistA.request('/api/users/search?q=producer_a')
const target = (search.json?.users ?? []).find(u => u.username === 'producer_a')
r('user search finds producer A', !!target, JSON.stringify(search.json).slice(0, 120))
if (target) {
  const convo = await artistA.request('/api/conversations', { method: 'POST', body: { userId: target.id } })
  const conversationId = convo.json?.conversation?.id ?? convo.json?.id
  r('conversation created', convo.status < 300, `${convo.status} id=${conversationId}`)
  if (conversationId) {
    await artistA.request(`/api/conversations/${conversationId}/messages`, { method: 'POST', body: { text: 'QA secret message' } })
    const artistB = new Session(); await artistB.login('artist-b@resend.dev')
    const stranger = await artistB.request(`/api/conversations/${conversationId}/messages`)
    r('IDOR: artist B cannot read artist A conversation', stranger.status >= 400 && stranger.status < 500, `${stranger.status} ${JSON.stringify(stranger.json).slice(0, 60)}`)
    const participant = await producerA.request(`/api/conversations/${conversationId}/messages`)
    r('participant can read', participant.status < 300, `${participant.status}`)
  }
}

await import('node:fs').then(fs => fs.writeFileSync('tests/qa-deep2-results.json', JSON.stringify(out, null, 2)))
console.log(`\n${out.filter(x => x.pass).length}/${out.length} fix-up checks passed`)
await prisma.$disconnect()
