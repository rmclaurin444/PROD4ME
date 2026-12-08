// Create a real TEST-MODE connected account via Stripe API (mirrors lib/payouts.ts params)
// then attach it to producer A in the test DB.
import { readFileSync, writeFileSync } from 'node:fs'
import { PrismaClient } from '@prisma/client'

const key = process.env.STRIPE_SECRET_KEY
const prisma = new PrismaClient()
const out = []
const r = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? '✓' : '✗'} ${name} — ${detail}`) }

const body = {
  contact_email: 'producer-a@resend.dev',
  display_name: 'producer_a',
  dashboard: 'express',
  identity: { country: 'us' },
  configuration: {
    recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
  },
  defaults: {
    currency: 'usd',
    responsibilities: { fees_collector: 'application', losses_collector: 'application' },
  },
  include: ['configuration.recipient', 'requirements'],
  metadata: { userId: 'qa-direct' },
}
const res = await fetch('https://api.stripe.com/v2/core/accounts', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Stripe-Version': '2026-11-18.endive' },
  body: JSON.stringify(body),
})
const account = await res.json()
r('Stripe v2 account created (test mode)', res.ok, `${res.status} ${JSON.stringify(account).slice(0, 200)}`)

if (res.ok) {
  const user = await prisma.user.update({
    where: { email: 'producer-a@resend.dev' },
    data: { stripeAccountId: account.id, payoutsStatus: 'ACTIVE' },
    select: { id: true, stripeAccountId: true },
  })
  r('producer A activated with real test account', true, user.stripeAccountId)
  writeFileSync('tests/.qa-account.json', JSON.stringify({ accountId: account.id }))
}
writeFileSync('tests/.qa-onboard-direct.json', JSON.stringify(out, null, 2))
await prisma.$disconnect()
