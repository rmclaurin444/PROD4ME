/**
 * Small CSP check: fetches two pages from a running production server and
 * confirms the policy header is present with a different nonce each request.
 *
 *   BASE_URL=http://localhost:3000 node scripts/check-csp.ts
 */
export {}

const base = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
const headerNames = ['content-security-policy', 'content-security-policy-report-only']

function nonceFrom(header: string): string {
  const match = header.match(/'nonce-([^']+)'/)
  if (!match) throw new Error('CSP header has no nonce')
  return match[1]
}

async function fetchPolicy(path: string) {
  const res = await fetch(`${base}${path}`, { redirect: 'manual' })
  const name = headerNames.find(n => res.headers.get(n))
  const value = name ? res.headers.get(name) : null
  if (!name || !value) throw new Error(`${path} returned no CSP header (status ${res.status})`)
  return { path, status: res.status, header: name, nonce: nonceFrom(value), value }
}

const first = await fetchPolicy('/login')
const second = await fetchPolicy('/signup')
if (first.nonce === second.nonce) throw new Error('CSP nonce did not change between requests')
console.log(
  `CSP ok: ${first.header} with changing nonces (${first.path} ${first.nonce.slice(0, 8)}…, ${second.path} ${second.nonce.slice(0, 8)}…)`
)
