// QA API harness: Auth.js credentials login via CSRF dance + cookie jar
const BASE = process.env.QA_BASE ?? 'http://localhost:3001'

export class Session {
  cookies = new Map()

  header() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
  }

  /** Merge Set-Cookie pairs; Auth.js may split the session across chunked cookies. */
  ingest(res) {
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';')
      const idx = pair.indexOf('=')
      this.cookies.set(pair.slice(0, idx).trim(), pair.slice(idx + 1).trim())
    }
  }

  async request(path, { method = 'GET', body, form, headers = {} } = {}) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
        Cookie: this.header(),
        ...headers,
      },
      body: form
        ? new URLSearchParams(form) // object → fetch sets the urlencoded header itself
        : body !== undefined && body !== null && method !== 'GET' && method !== 'HEAD'
          ? JSON.stringify(body)
          : undefined,
      redirect: 'manual',
    })
    this.ingest(res)
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { json = { raw: text.slice(0, 300) } }
    return { status: res.status, json, text, headers: res.headers }
  }

  /** Auth.js credentials flow: CSRF token then urlencoded callback. */
  async login(email, password = 'qaPassword123!') {
    for (const k of [...this.cookies.keys()]) if (k.includes('session') || k.includes('csrf')) this.cookies.delete(k)
    const csrf = await this.request('/api/auth/csrf')
    if (!csrf.json?.csrfToken) throw new Error(`no csrf token: ${csrf.status}`)
    await this.request('/api/auth/callback/credentials', {
      method: 'POST',
      form: { csrfToken: csrf.json.csrfToken, identifier: email, password },
    })
    const check = await this.request('/api/account')
    if (check.status !== 200) throw new Error(`login failed for ${email}: ${check.status}`)
    return this
  }
}

export const result = (name, pass, detail) => ({ name, pass, detail })
