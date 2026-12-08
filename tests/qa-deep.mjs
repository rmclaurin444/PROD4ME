// Phase 3/4 deep checks: business rules, IDOR, R2, client bundles, cookies, error pages
import { Session } from './qa-harness.mjs'

const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

const artistA = new Session(); await artistA.login('artist-a@resend.dev')
const artistB = new Session(); await artistB.login('artist-b@resend.dev')
const producerA = new Session(); await producerA.login('producer-a@resend.dev')
const producerB = new Session(); await producerB.login('producer-b@resend.dev')

// fetch ids
const feed = await artistA.request('/api/feed')
const beats = feed.json?.beats ?? []
const beatB1 = beats.find(b => b.title === 'QA Beat B1')
r('feed shows other producers beats to artist A', beats.length > 0, `${beats.length} beats, B1=${!!beatB1}`)
if (!beatB1) process.exit(0)

// --- business rule: offer cannot exceed listing price
const tooHigh = await artistA.request('/api/offers', { method: 'POST', body: { beatId: beatB1.id, licenseType: 'NON_EXCLUSIVE', amount: 999999 } })
r('P1 check: offer above listing price rejected', tooHigh.status >= 400 && tooHigh.status < 500, `${tooHigh.status} ${JSON.stringify(tooHigh.json).slice(0, 80)}`)

// --- valid offer, then producer B accepts
const offer = await artistA.request('/api/offers', { method: 'POST', body: { beatId: beatB1.id, licenseType: 'NON_EXCLUSIVE', amount: 1800, message: 'QA offer' } })
r('valid offer created', offer.status === 201 || offer.status === 200, `${offer.status} ${JSON.stringify(offer.json).slice(0, 80)}`)
const offerId = offer.json?.id ?? offer.json?.offer?.id

// producer B (owner) accepts
const accepted = await producerB.request(`/api/offers/${offerId}`, { method: 'PATCH', body: { action: 'accept' } })
r('producer B (owner) accepts offer', accepted.status < 300, `${accepted.status} ${JSON.stringify(accepted.json).slice(0, 80)}`)
// artist B tries to accept A's offer (wrong user)
const wrongAccept = await artistB.request(`/api/offers/${offerId}`, { method: 'PATCH', body: { action: 'accept' } })
r('IDOR: artist B cannot accept artist A offer', wrongAccept.status >= 400 && wrongAccept.status < 500, `${wrongAccept.status} ${JSON.stringify(wrongAccept.json).slice(0, 80)}`)
// producer A (not the owner of B1) tries to accept
const wrongAccept2 = await producerA.request(`/api/offers/${offerId}`, { method: 'PATCH', body: { action: 'accept' } })
r('IDOR: producer A cannot accept offers for producer B beat', wrongAccept2.status >= 400 && wrongAccept2.status < 500, `${wrongAccept2.status} ${JSON.stringify(wrongAccept2.json).slice(0, 80)}`)

// --- IDOR: producer B edits producer A beat
const beatA1 = (await artistA.request('/api/feed')).json?.beats?.find(b => b.title === 'QA Beat A1')
if (beatA1) {
  const editOther = await producerB.request(`/api/beats/${beatA1.id}`, { method: 'PATCH', body: { price: 1 } })
  r('IDOR: producer B cannot edit producer A beat', editOther.status >= 400 && editOther.status < 500, `${editOther.status} ${JSON.stringify(editOther.json).slice(0, 80)}`)
  const insightsOther = await producerB.request(`/api/beats/${beatA1.id}/insights`)
  r('IDOR: producer B cannot view producer A insights', insightsOther.status >= 400 && insightsOther.status < 500, `${insightsOther.status} ${JSON.stringify(insightsOther.json).slice(0, 80)}`)
} else {
  r('feed A1 for artist A', false, 'QA Beat A1 not in feed')
}

// --- exclusive price save (business rule from protocol)
if (beatA1) {
  const exclusive = await producerA.request(`/api/beats/${beatA1.id}`, { method: 'PATCH', body: { price: 10, exclusivePrice: 60 } })
  r('producer sets exclusive license price', exclusive.status < 300, `${exclusive.status} ${JSON.stringify(exclusive.json).slice(0, 100)}`)
}

// --- messaging: artist A ↔ producer A conversation; artist B cannot read
const convo = await artistA.request('/api/conversations', { method: 'POST', body: { userId: (await producerA.request('/api/account')).json.id } })
r('conversation created', convo.status < 300, `${convo.status} ${JSON.stringify(convo.json).slice(0, 80)}`)
const conversationId = convo.json?.conversation?.id ?? convo.json?.id
if (conversationId) {
  const sent = await artistA.request(`/api/conversations/${conversationId}/messages`, { method: 'POST', body: { text: 'QA secret message' } })
  r('message sent', sent.status < 300, `${sent.status}`)
  const strangerRead = await artistB.request(`/api/conversations/${conversationId}/messages`)
  r('IDOR: artist B cannot read artist A conversation', strangerRead.status >= 400 && strangerRead.status < 500, `${strangerRead.status} ${JSON.stringify(strangerRead.json).slice(0, 80)}`)
  const producerRead = await producerA.request(`/api/conversations/${conversationId}/messages`)
  r('producer A (participant) can read', producerRead.status < 300, `${producerRead.status}`)
}

// --- comments: artist A comments; XSS payload stored/rendered as text
const xss = await artistA.request(`/api/comments/${beatB1.id}`, { method: 'POST', body: { text: '<script>alert(1)</script>"><img src=x onerror=alert(1)>' } })
r('comment with XSS payload accepted for storage', xss.status < 300, `${xss.status} ${JSON.stringify(xss.json).slice(0, 100)}`)
const list = await artistA.request(`/api/comments/${beatB1.id}`)
const stored = JSON.stringify(list.json)
r('XSS payload stored as text (no HTML execution server-side)', stored.includes('<script>alert(1)</script>'), stored.slice(0, 120))

// --- profile: PATCH only edits self (no user id in body — verify it ignores foreign ids)
const profilePatch = await artistB.request('/api/profile', { method: 'PATCH', body: { bio: 'hijack attempt' } })
r('profile PATCH edits self only (no id param)', profilePatch.status < 300 && !JSON.stringify(profilePatch.json).includes('artist_a'), `${profilePatch.status} ${JSON.stringify(profilePatch.json).slice(0, 80)}`)

// --- oversized comment
const big = 'x'.repeat(400)
const tooBig = await artistA.request(`/api/comments/${beatB1.id}`, { method: 'POST', body: { text: big } })
r('oversized comment rejected', tooBig.status === 400, `${tooBig.status} ${JSON.stringify(tooBig.json).slice(0, 60)}`)

// --- free beat logic: artist A claims free beat A2? A2 belongs to producer A (same as producer A? artist A vs producer A different users) 
const freeBeat = (await artistA.request('/api/feed')).json?.beats?.find(b => b.title === 'QA Beat A2')
if (freeBeat) {
  const claim = await artistA.request('/api/licenses/free', { method: 'POST', body: { beatId: freeBeat.id } })
  r('free claim works', claim.status < 300, `${claim.status} ${JSON.stringify(claim.json).slice(0, 80)}`)
  const double = await artistA.request('/api/licenses/free', { method: 'POST', body: { beatId: freeBeat.id } })
  r('duplicate free claim rejected', double.status >= 400, `${double.status} ${JSON.stringify(double.json).slice(0, 80)}`)
  const producerSelf = await producerA.request('/api/licenses/free', { method: 'POST', body: { beatId: freeBeat.id } })
  r('producer cannot free-claim own beat', producerSelf.status >= 400, `${producerSelf.status} ${JSON.stringify(producerSelf.json).slice(0, 80)}`)
}

// --- download route (403 without license on paid beat)
const dl = await artistB.request(`/api/beats/${beatB1.id}/download`)
r('download 403 without license', dl.status === 403, `${dl.status}`)

await import('node:fs').then(fs => fs.writeFileSync('tests/qa-deep-results.json', JSON.stringify(out, null, 2)))
console.log(`\n${out.filter(x => x.pass).length}/${out.length} deep checks passed`)
