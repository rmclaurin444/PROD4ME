import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Real-Postgres tests: row locking can't be shown with a mocked client.
 * Skipped unless TEST_DATABASE_URL points at a migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://… pnpm test lib/purchase-safety.test.ts
 */
const url = process.env.TEST_DATABASE_URL

const fake = vi.hoisted(() => ({
  refund: vi.fn(),
  event: null as unknown,
}))
vi.mock('@/lib/stripe', () => ({
  stripeConfigError: () => null,
  getStripe: () => ({
    refunds: { create: fake.refund },
    webhooks: { constructEventAsync: async () => fake.event },
  }),
}))
vi.mock('@/lib/emails/send', () => ({
  sendPaymentEmails: async () => {},
  sendExclusiveSoldEmails: async () => {},
  sendOfferExpiredEmails: async () => {},
}))

describe.skipIf(!url)('purchase safety (database)', async () => {
  if (!url) return
  process.env.DATABASE_URL = url
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test'
  process.env.R2_ENDPOINT = 'http://localhost:9'
  process.env.R2_ACCESS_KEY_ID = 'test'
  process.env.R2_SECRET_ACCESS_KEY = 'test'
  process.env.R2_PRIVATE_BUCKET = 'audio'
  process.env.R2_PUBLIC_BUCKET = 'art'
  const { prisma } = await import('@/lib/prisma')
  const { finalizeCheckoutSession } = await import('@/lib/finalize')
  const { POST } = await import('@/app/api/webhooks/stripe/route')
  const { getFeedPage, getFollowingPage } = await import('@/lib/recommendations/feed')

  let n = 0
  const id = () => `ps${Date.now().toString(36)}${++n}`
  const user = (role: 'PRODUCER' | 'ARTIST') => {
    const key = id()
    return prisma.user.create({ data: { email: `${key}@purchase.test`, username: key, name: key, role } })
  }
  const beatBy = (producerId: string, data: object = {}) =>
    prisma.beat.create({ data: { title: id(), audioKey: 'audio/x.mp3', price: 20, producerId, ...data } })
  const pay = async (beatId: string, artistId: string, licenseType: 'EXCLUSIVE' | 'NON_EXCLUSIVE') => {
    const key = id()
    const payment = await prisma.payment.create({
      data: { stripeSessionId: `cs_${key}`, amountCents: 5000, beatId, artistId, licenseType },
    })
    return {
      payment,
      session: {
        id: payment.stripeSessionId,
        payment_status: 'paid' as const,
        payment_intent: `pi_${key}`,
        metadata: { paymentId: payment.id },
      },
    }
  }
  const statusOf = async (paymentId: string) =>
    (await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status
  const deliver = (session: object) => {
    fake.event = { type: 'checkout.session.completed', data: { object: session } }
    return POST(
      new Request('http://test/api/webhooks/stripe', {
        method: 'POST',
        headers: { 'stripe-signature': 'x' },
        body: '{}',
      }),
    )
  }

  beforeEach(() => {
    fake.refund.mockReset().mockResolvedValue({ id: 're_1' })
  })
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@purchase.test' } } })
    await prisma.$disconnect()
  })

  it('sells an exclusive once when two buyers finalize together, refunding the other', async () => {
    const [producer, a, b] = await Promise.all([user('PRODUCER'), user('ARTIST'), user('ARTIST')])
    for (let round = 0; round < 15; round++) {
      fake.refund.mockClear()
      const beat = await beatBy(producer.id)
      const one = await pay(beat.id, a.id, 'EXCLUSIVE')
      const two = await pay(beat.id, b.id, 'EXCLUSIVE')
      await Promise.all([finalizeCheckoutSession(one.session), finalizeCheckoutSession(two.session)])
      expect(await prisma.license.count({ where: { beatId: beat.id } })).toBe(1)
      expect([await statusOf(one.payment.id), await statusOf(two.payment.id)].sort()).toEqual(['REFUNDED', 'SUCCEEDED'])
      expect(fake.refund).toHaveBeenCalledTimes(1)
    }
  })

  it('fulfills once when the webhook and success page finalize the same payment', async () => {
    const [producer, a] = await Promise.all([user('PRODUCER'), user('ARTIST')])
    const beat = await beatBy(producer.id)
    const { payment, session } = await pay(beat.id, a.id, 'EXCLUSIVE')
    await Promise.all([finalizeCheckoutSession(session), finalizeCheckoutSession(session)])
    expect(await statusOf(payment.id)).toBe('SUCCEEDED')
    expect(await prisma.license.count({ where: { beatId: beat.id } })).toBe(1)
    expect(fake.refund).not.toHaveBeenCalled()
  })

  it('refunds a second payment for a license the artist already owns', async () => {
    const [producer, a] = await Promise.all([user('PRODUCER'), user('ARTIST')])
    const beat = await beatBy(producer.id)
    const one = await pay(beat.id, a.id, 'NON_EXCLUSIVE')
    const two = await pay(beat.id, a.id, 'NON_EXCLUSIVE')
    await finalizeCheckoutSession(one.session)
    await finalizeCheckoutSession(two.session)
    expect(await statusOf(one.payment.id)).toBe('SUCCEEDED')
    expect(await statusOf(two.payment.id)).toBe('REFUNDED')
  })

  it('answers 500 while a refund is failing, then refunds on redelivery', async () => {
    const [producer, a] = await Promise.all([user('PRODUCER'), user('ARTIST')])
    const beat = await beatBy(producer.id, { exclusiveSold: true })
    const { payment, session } = await pay(beat.id, a.id, 'EXCLUSIVE')
    fake.refund.mockRejectedValueOnce(new Error('stripe is down'))
    expect((await deliver(session)).status).toBe(500)
    expect(await statusOf(payment.id)).toBe('FAILED')
    expect((await deliver(session)).status).toBe(200)
    expect(await statusOf(payment.id)).toBe('REFUNDED')
    expect((await deliver(session)).status).toBe(200)
    expect(fake.refund).toHaveBeenCalledTimes(2)
  })

  it('treats an already refunded charge as refunded', async () => {
    const [producer, a] = await Promise.all([user('PRODUCER'), user('ARTIST')])
    const beat = await beatBy(producer.id, { exclusiveSold: true })
    const { payment, session } = await pay(beat.id, a.id, 'EXCLUSIVE')
    fake.refund.mockRejectedValueOnce(Object.assign(new Error('done'), { code: 'charge_already_refunded' }))
    expect((await deliver(session)).status).toBe(200)
    expect(await statusOf(payment.id)).toBe('REFUNDED')
  })

  it('keeps removed beats and suspended producers out of every feed mode', async () => {
    const [producer, suspended, warm, cold] = await Promise.all([
      user('PRODUCER'), user('PRODUCER'), user('ARTIST'), user('ARTIST'),
    ])
    await prisma.user.update({ where: { id: suspended.id }, data: { suspendedAt: new Date() } })
    const key = id()
    const tag = await prisma.tag.create({ data: { name: key, slug: key } })
    const tags = { connect: { id: tag.id } }
    const visible = await beatBy(producer.id, { tags })
    const removed = await beatBy(producer.id, { tags, removedAt: new Date() })
    const hidden = await beatBy(suspended.id, { tags })
    const vector = `[1,${Array(511).fill(0).join(',')}]`
    await prisma.$executeRaw`UPDATE "Beat" SET "tagVector" = ${vector}::vector WHERE id IN (${visible.id}, ${removed.id}, ${hidden.id})`
    await prisma.$executeRaw`UPDATE "User" SET "tasteVector" = ${vector}::vector WHERE id = ${warm.id}`
    const old = await beatBy(producer.id, { visibility: 'PRIVATE' })
    await prisma.engagementEvent.createMany({
      data: Array.from({ length: 6 }, () => ({ userId: warm.id, beatId: old.id, type: 'PLAY_COMPLETE' as const })),
    })
    await prisma.follow.createMany({
      data: [producer.id, suspended.id].map(followingId => ({ followerId: warm.id, followingId })),
    })

    const warmPage = await getFeedPage(warm.id)
    expect(warmPage.coldStart).toBe(false)
    const pages = [
      warmPage,
      await getFeedPage(cold.id),
      await getFeedPage(cold.id, { tag: key }),
      await getFollowingPage(warm.id),
    ]
    for (const page of pages) {
      const ids = page.beats.map(beat => beat.id)
      expect(ids).toContain(visible.id)
      expect(ids).not.toContain(removed.id)
      expect(ids).not.toContain(hidden.id)
    }
    await prisma.tag.delete({ where: { id: tag.id } })
  })
})
