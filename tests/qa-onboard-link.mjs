// Create a single-use account_onboarding link for the QA test account (direct API)
import { writeFileSync } from 'node:fs'
import { readFileSync } from 'node:fs'

const { accountId } = JSON.parse(readFileSync('tests/.qa-account.json', 'utf8'))
const key = process.env.STRIPE_SECRET_KEY
const urls = {
  refresh_url: 'https://prod4me.com/qa-refresh',
  return_url: 'https://prod4me.com/qa-return',
  collection_options: { fields: 'eventually_due' },
}
const res = await fetch('https://api.stripe.com/v2/core/account_links', {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Stripe-Version': '2026-11-18.endive' },
  body: JSON.stringify({ account: accountId, use_case: { type: 'account_onboarding', account_onboarding: urls } }),
})
const link = await res.json()
console.log(res.status, link.url ?? JSON.stringify(link))
if (link.url) writeFileSync('tests/.qa-onboard-link.txt', link.url)
