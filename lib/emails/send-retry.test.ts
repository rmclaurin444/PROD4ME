import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Real-Postgres email retry tests (Round-2 fix 2). Skipped unless
 * TEST_DATABASE_URL points at a migrated, disposable database:
 *   TEST_DATABASE_URL=postgresql://… pnpm test lib/emails/send-retry.test.ts
 */
const url = process.env.TEST_DATABASE_URL

const mocks = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  throwReceipt: false,
  delivered: [] as string[],
}))

vi.mock('../email.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../email.ts')>()
  return {
    ...actual,
    sendEmail: mocks.sendEmail,
  }
})

vi.mock('./receipt.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('./receipt.ts')>()
  return {
    ...actual,
    receiptEmail: (details: Parameters<typeof actual.receiptEmail>[0]) => {
      if (mocks.throwReceipt) {
        throw new Error('template failure for secret-body@example.test')
      }
      return actual.receiptEmail(details)
    },
  }
})

describe.skipIf(!url)('email retry behavior (database)', async () => {
  if (!url) return
  process.env.DATABASE_URL = url
  const { prisma } = await import('../prisma.ts')
  const send = await import('./send.ts')

  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
  const prefix = `r2-email-${stamp}`
  let n = 0

  async function makeUser(role: 'PRODUCER' | 'ARTIST') {
    n += 1
    return prisma.user.create({
      data: {
        email: `${prefix}-${n}@test.dev`,
        username: `${role === 'PRODUCER' ? 'p' : 'a'}_${n}_${stamp}`.slice(0, 28),
        name: `Email Retry ${n}`,
        role,
        emailVerifiedAt: new Date(),
      },
    })
  }

  async function makeSale() {
    const producer = await makeUser('PRODUCER')
    const artist = await makeUser('ARTIST')
    const beat = await prisma.beat.create({
      data: { title: `Retry Beat ${n}`, audioKey: 'retry/none.mp3', price: 20, producerId: producer.id },
    })
    const payment = await prisma.payment.create({
      data: {
        stripeSessionId: `cs_test_retry_${stamp}_${n}`,
        amountCents: 2000,
        status: 'SUCCEEDED',
        beatId: beat.id,
        artistId: artist.id,
        licenseType: 'NON_EXCLUSIVE',
      },
    })
    return { producer, artist, payment }
  }

  beforeEach(() => {
    mocks.delivered.length = 0
    mocks.throwReceipt = false
    mocks.sendEmail.mockReset()
    mocks.sendEmail.mockImplementation(async (content: { to: string }) => {
      mocks.delivered.push(content.to)
      return { sent: true, id: 're_test' }
    })
  })

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } }).catch(() => {})
    await prisma.$disconnect()
  })

  it('provider fails once, then recovers: the job retries and each recipient gets one email', async () => {
    const { producer, artist, payment } = await makeSale()
    let failed = false
    mocks.sendEmail.mockImplementation(async (content: { to: string }) => {
      if (!failed) {
        failed = true
        throw new Error(`provider down for ${artist.email}; html secret-content`)
      }
      mocks.delivered.push(content.to)
      return { sent: true, id: 're_test' }
    })

    await expect(send.sendPaymentEmails(payment.id)).rejects.toThrow()
    await send.sendPaymentEmails(payment.id)
    expect(mocks.delivered.filter(email => email === artist.email)).toHaveLength(1)
    expect(mocks.delivered.filter(email => email === producer.email)).toHaveLength(1)
    const row = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(row.receiptSentAt).not.toBeNull()
    expect(row.saleNoticeSentAt).not.toBeNull()
  })

  it('does not leak addresses or content in the retry error', async () => {
    const { artist, payment } = await makeSale()
    mocks.sendEmail.mockImplementation(async (content: { to: string }) => {
      if (content.to === artist.email) {
        throw new Error(`provider rejected ${artist.email}: secret-content`)
      }
      mocks.delivered.push(content.to)
      return { sent: true, id: 're_test' }
    })
    const error = await send.sendPaymentEmails(payment.id).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    const message = (error as Error).message
    expect(message).not.toContain(artist.email)
    expect(message).not.toContain(artist.email.split('@')[0]!)
    expect(message).not.toContain('secret-content')
  })

  it('receipt fails and the sale notice succeeds: only the receipt is retried', async () => {
    const { producer, artist, payment } = await makeSale()
    let receiptAttempts = 0
    mocks.sendEmail.mockImplementation(async (content: { to: string }) => {
      if (content.to === artist.email) {
        receiptAttempts += 1
        if (receiptAttempts === 1) throw new Error('receipt provider failed')
      }
      mocks.delivered.push(content.to)
      return { sent: true, id: 're_test' }
    })

    await expect(send.sendPaymentEmails(payment.id)).rejects.toThrow()
    expect(mocks.delivered).toEqual([producer.email])
    const afterFail = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(afterFail.receiptSentAt).toBeNull()
    expect(afterFail.saleNoticeSentAt).not.toBeNull()

    await send.sendPaymentEmails(payment.id)
    expect(mocks.delivered.filter(email => email === producer.email)).toHaveLength(1)
    expect(mocks.delivered.filter(email => email === artist.email)).toHaveLength(1)
    const final = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(final.receiptSentAt).not.toBeNull()
    expect(final.saleNoticeSentAt).not.toBeNull()
  })

  it('email template throws: receiptSentAt stays null and the sale notice still tries', async () => {
    const { producer, artist, payment } = await makeSale()
    mocks.throwReceipt = true

    await expect(send.sendPaymentEmails(payment.id)).rejects.toThrow()
    const afterFail = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(afterFail.receiptSentAt).toBeNull()
    // The sale notice is still attempted even though the receipt template failed.
    expect(mocks.delivered).toEqual([producer.email])

    mocks.throwReceipt = false
    await send.sendPaymentEmails(payment.id)
    expect(mocks.delivered.filter(email => email === artist.email)).toHaveLength(1)
    expect(mocks.delivered.filter(email => email === producer.email)).toHaveLength(1)
    const final = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(final.receiptSentAt).not.toBeNull()
  })

  it('sendToArtists tries every recipient, then throws so only failed ones retry', async () => {
    const producer = await makeUser('PRODUCER')
    const artistOne = await makeUser('ARTIST')
    const artistTwo = await makeUser('ARTIST')
    const beat = await prisma.beat.create({
      data: { title: `Retry Offer Beat ${n}`, audioKey: 'retry/none.mp3', price: 20, producerId: producer.id },
    })
    const makeOffer = (artistId: string, amountCents: number) =>
      prisma.offer.create({
        data: {
          beatId: beat.id,
          artistId,
          producerId: producer.id,
          licenseType: 'NON_EXCLUSIVE',
          listingPriceCents: 2000,
          amountCents,
          status: 'EXPIRED',
          expiresAt: null,
        },
      })
    const offerOne = await makeOffer(artistOne.id, 1500)
    const offerTwo = await makeOffer(artistTwo.id, 1600)

    let failedOne = false
    mocks.sendEmail.mockImplementation(async (content: { to: string }) => {
      if (content.to === artistOne.email && !failedOne) {
        failedOne = true
        throw new Error('one recipient failed')
      }
      mocks.delivered.push(content.to)
      return { sent: true, id: 're_test' }
    })

    await expect(send.sendOfferExpiredEmails([offerOne.id, offerTwo.id])).rejects.toThrow()
    expect(mocks.delivered).toEqual([artistTwo.email])

    await send.sendOfferExpiredEmails([offerOne.id, offerTwo.id])
    expect(mocks.delivered.filter(email => email === artistOne.email)).toHaveLength(1)
    expect(mocks.delivered.filter(email => email === artistTwo.email)).toHaveLength(1)
  })

  it('development sendEmail {sent:false} is not a failure', async () => {
    const { producer, artist, payment } = await makeSale()
    mocks.sendEmail.mockResolvedValue({ sent: false, id: null })
    await send.sendPaymentEmails(payment.id)
    const row = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(row.receiptSentAt).not.toBeNull()
    expect(row.saleNoticeSentAt).not.toBeNull()
    expect(mocks.delivered).toHaveLength(0)
    // keep `producer`/`artist` referenced for type-only fixture clarity
    expect(producer.id).toBeTruthy()
    expect(artist.id).toBeTruthy()
  })
})
