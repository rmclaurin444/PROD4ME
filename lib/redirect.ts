/**
 * Returns a safe same-origin path for post-login redirects. Absolute URLs,
 * protocol-relative URLs, backslash tricks and malformed input fall back.
 * Shared by client forms (Google button/callbackUrl) and server routes.
 */
export function safeCallbackPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw) return fallback
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return fallback
  try {
    const base = 'http://localhost'
    const url = new URL(raw, base)
    if (url.origin !== base) return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}
