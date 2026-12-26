/**
 * Round-2 fix 5: dead-lettered refund jobs alert exactly once.
 * Run against a disposable migrated database:
 *   DATABASE_URL=<url> node --import tsx --test scripts/dead-letter-alert.test.ts
 */
import { test, after } from 'node:test'
import assert from 'node:assert/strict'

process.env.STRIPE_SECRET_KEY = ''
process.env.RESEND_BASE_URL = 'http://127.0.0.1:1/api'
process.env.RESEND_API_KEY = ''
process.env.CRON_SECRET = 'dead-letter-test-secret'
delete process.env.ALERT_WEBHOOK_URL

const { prisma } = await import('../lib/prisma.ts')
const {
  createBoss,
  ensureQueues,
  stopProducerBoss,
  QUEUE_NAMES,
} = await import('../lib/jobs/queue.ts')
const { handleDeadLetterJob, handleRefundRetry } = await import('../lib/jobs/handlers.ts')

const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const prefix = `dl-${stamp}`
const alerts: Array<Record<string, unknown>> = []
const originalError = console.error
console.error = (...args: unknown[]) => {
  if (args[0] === '[ALERT]' && typeof args[1] === 'string') {
    try {
      alerts.push(JSON.parse(args[1]) as Record<string, unknown>)
      return
    } catch {
      // fall through
    }
  }
  originalError(...args)
}

const workerBoss = createBoss('worker')
await workerBoss.start()
await ensureQueues(workerBoss)
await workerBoss.work<{ paymentId: string }>(QUEUE_NAMES.refundRetry, async jobs => {
  for (const job of jobs) await handleRefundRetry(job)
})
await workerBoss.work(
  QUEUE_NAMES.deadLetter,
  { includeMetadata: true },
  async jobs => {
    for (const job of jobs) await handleDeadLetterJob(job)
  },
)

const producer = await prisma.user.create({
  data: {
    email: `${prefix}-producer@test.dev`,
    username: `${prefix}_p`.replace(/[^a-z0-9_]/gi, '_').slice(0, 28),
    name: 'DL Producer',
    role: 'PRODUCER',
  },
})
const artist = await prisma.user.create({
  data: {
    email: `${prefix}-artist@test.dev`,
    username: `${prefix}_a`.replace(/[^a-z0-9_]/gi, '_').slice(0, 28),
    name: 'DL Artist',
    role: 'ARTIST',
  },
})
const beat = await prisma.beat.create({
  data: { title: `${prefix} beat`, audioKey: 'dl/none.mp3', price: 10, producerId: producer.id },
})
const payment = await prisma.payment.create({
  data: {
    stripeSessionId: `cs_test_${prefix}`,
    amountCents: 1000,
    status: 'FAILED',
    beatId: beat.id,
    artistId: artist.id,
    licenseType: 'NON_EXCLUSIVE',
  },
})

async function waitFor(check: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return true
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  return false
}

after(async () => {
  await workerBoss.stop({ graceful: true, timeout: 10_000 }).catch(() => {})
  await stopProducerBoss().catch(() => {})
  console.error = originalError
  await prisma.user.deleteMany({ where: { email: { startsWith: prefix } } }).catch(() => {})
  await prisma.$disconnect()
})

test('a refund using up its retries sends exactly one alert and alerts cron sends no more', async () => {
  // retryLimit 0 makes the first failure dead-letter immediately in the test.
  await workerBoss.send(
    QUEUE_NAMES.refundRetry,
    { paymentId: payment.id },
    { retryLimit: 0, retryDelay: 0 },
  )
  const alerted = await waitFor(() => alerts.length > 0, 10_000)
  assert.ok(alerted, 'dead-lettered refund emits an alert')
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(alerts.length, 1, 'exactly one alert for the dead-lettered job')
  const payload = alerts[0]!
  assert.equal(payload.kind, 'failed_refund')
  const details = payload.details as Record<string, unknown>
  assert.equal(details.paymentId, payment.id)
  assert.ok(details.jobId, 'includes the job id')
  assert.ok(!JSON.stringify(payload).includes('@'), 'no email address in the alert')

  const { GET } = await import('../app/api/cron/alerts/route.ts')
  const response = await GET(
    new Request('http://test/api/cron/alerts', {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    }),
  )
  assert.equal(response.status, 200)
  await new Promise(resolve => setTimeout(resolve, 500))
  assert.equal(alerts.length, 1, 'alerts cron does not repeat the refund alert')
})
