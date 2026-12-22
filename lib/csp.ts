/**
 * Content-Security-Policy builder for the Next.js proxy.
 *
 * Uses a fresh per-request nonce for scripts only (see Next's CSP guide);
 * styles keep 'unsafe-inline' because many components use React style props.
 * Stripe origins are the exact entries from Stripe's CSP guide for Stripe.js
 * and embedded Checkout. R2 origins come from the same env values storage.ts
 * snapshots at startup. Shipped as Report-Only first until browser checks
 * across the payment/upload/Studio flows confirm no violations.
 */

export const CSP_HEADER_NAME = 'Content-Security-Policy-Report-Only'

function originOf(raw: string | undefined, fallbackProtocol = 'https'): string | null {
  const value = raw?.trim()
  if (!value) return null
  const withScheme = /^https?:\/\//i.test(value) ? value : `${fallbackProtocol}://${value}`
  try {
    return new URL(withScheme).origin
  } catch {
    return null
  }
}

function storageOrigins(): string[] {
  const rawEndpoint = (process.env.R2_ENDPOINT ?? '').trim()
  const endpointProtocol = rawEndpoint.startsWith('http://') ? 'http' : 'https'
  const endpoint = originOf(rawEndpoint, endpointProtocol)
  const publicUrl = originOf(process.env.R2_PUBLIC_URL, 'https')
  return Array.from(new Set([endpoint, publicUrl].filter((v): v is string => Boolean(v))))
}

export function buildCspHeader(nonce: string): string {
  const dev = process.env.NODE_ENV === 'development'
  const r2 = storageOrigins()
  const r2List = r2.join(' ')
  const connect = [
    "'self'",
    'https://api.stripe.com',
    'https://maps.googleapis.com',
    'https://checkout.stripe.com',
    ...r2,
    ...(dev ? ['ws://localhost:*', 'ws://127.0.0.1:*'] : []),
  ]

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https://*.stripe.com${r2List ? ` ${r2List}` : ''}`,
    `media-src 'self' blob:${r2List ? ` ${r2List}` : ''}`,
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    "frame-src 'self' https://*.js.stripe.com https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "report-to csp-endpoint",
  ]
  return directives.join('; ')
}
