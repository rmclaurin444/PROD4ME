/**
 * Prompt 16 tests: Resend / FreeResend switch.
 * Run:
 *   node --test scripts/email-provider.test.ts
 *
 * No email is sent to a real provider: a local fake HTTP server stands in for
 * FreeResend and records the request the resend package makes.
 *
 * The fake server validates the request body with the SAME rules as
 * FreeResend's `sendEmailSchema` (src/app/api/emails/route.ts, pinned commit
 * in DEPLOY.md 5c-1), so a payload real FreeResend would reject with 400
 * fails here too. An earlier version of this test accepted anything, which
 * hid a body that FreeResend rejects on every send.
 *
 * Coverage:
 *   1) RESEND_BASE_URL validation (lib/env.ts): valid URL + frs_ key passes;
 *      trailing slash, wrong path, bad scheme, not a URL, or a non-frs_ key
 *      fail with clear messages; unset means no check
 *   2) assertProductionEnv reports a bad RESEND_BASE_URL outside production
 *   3) with RESEND_BASE_URL set, sendEmail posts to {base}/emails with the
 *      Bearer frs_ key, and the provider label is "freeresend"
 *   4) provider errors are thrown with email addresses removed
 *   5) the body satisfies FreeResend's schema: `to` is an array and `from` is
 *      a bare address, with the display name stripped
 *   6) bareAddress / emailFromErrors / fromHeader
 *   7) providerErrorText reads both providers error shapes (FreeResend sends
 *      { error, details } with no name or message)
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

const { resendBaseUrlErrors, assertProductionEnv, bareAddress, emailFromErrors } =
  await import('../lib/env.ts')

/**
 * FreeResend's `sendEmailSchema`, by hand (we don't depend on zod). Returns
 * the list of reasons FreeResend would reject the body, newest upstream
 * reference: src/app/api/emails/route.ts.
 */
function freeresendRejections(body: Record<string, unknown>): string[] {
  const isAddress = (v: unknown) => typeof v === 'string' && /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(v)
  const problems: string[] = []
  if (!isAddress(body.from)) problems.push('Invalid from email')
  if (!Array.isArray(body.to)) problems.push(`Expected array, received ${typeof body.to}`)
  else if (body.to.length === 0) problems.push('At least one recipient is required')
  else if (!body.to.every(isAddress)) problems.push('Invalid to email')
  if (typeof body.subject !== 'string' || body.subject.length === 0) problems.push('Subject is required')
  if (!body.html && !body.text) problems.push('Either html or text content is required')
  return problems
}

test('the fake FreeResend rejects exactly what the real one rejects', () => {
  const ok = { from: 'a@b.co', to: ['c@d.co'], subject: 'S', html: '<p>h</p>' }
  assert.deepEqual(freeresendRejections(ok), [])
  assert.deepEqual(freeresendRejections({ ...ok, to: 'c@d.co' }), ['Expected array, received string'])
  assert.deepEqual(freeresendRejections({ ...ok, from: 'Name <a@b.co>' }), ['Invalid from email'])
  assert.deepEqual(freeresendRejections({ ...ok, to: [] }), ['At least one recipient is required'])
  assert.deepEqual(freeresendRejections({ ...ok, html: undefined }), ['Either html or text content is required'])
})

test('bareAddress pulls the address out of a From header', () => {
  assert.equal(bareAddress('PROD4ME <no-reply@mail.prod4me.studio>'), 'no-reply@mail.prod4me.studio')
  assert.equal(bareAddress('no-reply@mail.prod4me.studio'), 'no-reply@mail.prod4me.studio')
  assert.equal(bareAddress('  spaced@example.com  '), 'spaced@example.com')
  assert.equal(bareAddress('"Quoted Name" <a.b+c@sub.example.co.uk>'), 'a.b+c@sub.example.co.uk')
  assert.equal(bareAddress('PROD4ME'), null)
  assert.equal(bareAddress(''), null)
  assert.equal(bareAddress('no-reply@localhost'), null) // SES needs a real domain
  assert.equal(bareAddress('a@b.co, c@d.co'), null) // one address only
})

test('EMAIL_FROM is only checked when RESEND_BASE_URL is set', () => {
  const base = 'http://freeresend.railway.internal:3000/api'
  assert.deepEqual(emailFromErrors('anything at all', undefined), [])
  assert.deepEqual(emailFromErrors(undefined, undefined), [])
  assert.deepEqual(emailFromErrors('PROD4ME <no-reply@mail.prod4me.studio>', base), [])
  assert.deepEqual(emailFromErrors('no-reply@mail.prod4me.studio', base), [])
  assert.match(emailFromErrors(undefined, base)[0], /EMAIL_FROM is required/)
  assert.match(emailFromErrors('   ', base)[0], /EMAIL_FROM is required/)
  assert.match(emailFromErrors('PROD4ME', base)[0], /must contain one email address/)
})

test('RESEND_BASE_URL validation', () => {
  const key = 'frs_abc_secret'
  assert.deepEqual(resendBaseUrlErrors(undefined, 're_x'), [])
  assert.deepEqual(resendBaseUrlErrors('', 're_x'), [])
  assert.deepEqual(resendBaseUrlErrors('http://freeresend.railway.internal:3000/api', key), [])
  assert.deepEqual(resendBaseUrlErrors('https://mail.example.com/api', key), [])

  const slash = resendBaseUrlErrors('http://freeresend.railway.internal:3000/api/', key)
  assert.equal(slash.length, 1)
  assert.match(slash[0], /trailing|slash/)

  assert.match(resendBaseUrlErrors('http://freeresend.railway.internal:3000', key)[0], /end in \/api/)
  assert.match(resendBaseUrlErrors('http://host:3000/api/emails', key)[0], /end in \/api/)
  assert.match(resendBaseUrlErrors('ftp://host/api', key)[0], /http:\/\/ or https:\/\//)
  assert.match(resendBaseUrlErrors('freeresend/api', key)[0], /not a valid URL/)

  const wrongKey = resendBaseUrlErrors('http://host:3000/api', 're_resendkey')
  assert.equal(wrongKey.length, 1)
  assert.match(wrongKey[0], /frs_/)
  assert.match(resendBaseUrlErrors('http://host:3000/api', undefined)[0], /frs_/)
})

test('startup check reports a bad RESEND_BASE_URL in any environment', () => {
  const saved = {
    url: process.env.RESEND_BASE_URL,
    key: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
  }
  try {
    // EMAIL_FROM is required once RESEND_BASE_URL is set; set it so this test
    // reports only on the RESEND_BASE_URL / RESEND_API_KEY pair.
    process.env.EMAIL_FROM = 'PROD4ME <no-reply@mail.example.com>'
    process.env.RESEND_BASE_URL = 'http://freeresend.railway.internal:3000/api/'
    process.env.RESEND_API_KEY = 're_wrong'
    assert.throws(() => assertProductionEnv(), (err: Error) => {
      assert.match(err.message, /cannot start/)
      assert.match(err.message, /RESEND_BASE_URL/)
      assert.match(err.message, /RESEND_API_KEY/)
      assert.doesNotMatch(err.message, /re_wrong/) // never print the key
      return true
    })
    process.env.RESEND_BASE_URL = 'http://freeresend.railway.internal:3000/api'
    process.env.RESEND_API_KEY = 'frs_ok_secret'
    if (process.env.NODE_ENV !== 'production') assert.doesNotThrow(() => assertProductionEnv())
  } finally {
    if (saved.url === undefined) delete process.env.RESEND_BASE_URL
    else process.env.RESEND_BASE_URL = saved.url
    if (saved.key === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = saved.key
    if (saved.from === undefined) delete process.env.EMAIL_FROM
    else process.env.EMAIL_FROM = saved.from
  }
})

test('sendEmail goes through FreeResend when RESEND_BASE_URL is set', async () => {
  const requests: Array<{ method?: string; url?: string; auth?: string; body: Record<string, unknown> }> = []
  let failNext = false
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', chunk => (raw += chunk))
    req.on('end', () => {
      const body = JSON.parse(raw || '{}')
      requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body })
      res.setHeader('Content-Type', 'application/json')
      // What FreeResend does before it ever calls SES.
      const rejections = freeresendRejections(body)
      if (rejections.length > 0) {
        res.statusCode = 400
        res.end(JSON.stringify({ error: 'Invalid request data', details: rejections }))
        return
      }
      if (failNext) {
        // FreeResend's own error shape: `error`/`details`, with no `name` or
        // `message`. Reading only `message` would lose the reason entirely.
        res.statusCode = 400
        res.end(
          JSON.stringify({
            error: 'Invalid request data',
            details: ['Email address is not verified: someone@example.com'],
          })
        )
        return
      }
      res.end(JSON.stringify({ id: 'fake-id' }))
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo

  process.env.RESEND_BASE_URL = `http://127.0.0.1:${port}/api`
  process.env.RESEND_API_KEY = 'frs_test_secret'
  process.env.EMAIL_FROM = 'PROD4ME <no-reply@mail.example.com>'
  try {
    // lib/email.ts reads the variables when it loads
    const { sendEmail, emailProviderLabel, redactEmails, fromHeader } = await import('../lib/email.ts')
    assert.equal(emailProviderLabel(), 'freeresend')

    // The display name is kept for Resend and dropped for FreeResend.
    assert.equal(fromHeader('resend'), 'PROD4ME <no-reply@mail.example.com>')
    assert.equal(fromHeader('freeresend'), 'no-reply@mail.example.com')

    const result = await sendEmail({ to: 'artist@example.com', subject: 'Hi', heading: 'Hello', lines: ['Line'] })
    assert.deepEqual(result, { sent: true })
    assert.equal(requests.length, 1)
    assert.equal(requests[0].method, 'POST')
    assert.equal(requests[0].url, '/api/emails')
    assert.equal(requests[0].auth, 'Bearer frs_test_secret')
    assert.equal(requests[0].body.subject, 'Hi')
    // Bare address, not "PROD4ME <...>": FreeResend validates it as an email
    // and derives the sending domain from it with from.split("@")[1].
    assert.equal(requests[0].body.from, 'no-reply@mail.example.com')
    assert.deepEqual(requests[0].body.to, ['artist@example.com'])
    assert.deepEqual(freeresendRejections(requests[0].body), [])

    failNext = true
    await assert.rejects(
      sendEmail({ to: 'someone@example.com', subject: 'Hi', heading: 'Hello', lines: ['Line'] }),
      (err: Error) => {
        assert.match(err.message, /^FreeResend error: error: Invalid request data: /)
        // The reason survives, the address does not.
        assert.match(err.message, /Email address is not verified/)
        assert.doesNotMatch(err.message, /someone@example\.com/)
        assert.match(err.message, /\[address\]/)
        return true
      }
    )

    assert.equal(redactEmails('to a.b+c@sub.example.co.uk, ok'), 'to [address], ok')
    assert.equal(redactEmails('no address here'), 'no address here')
  } finally {
    server.close()
    delete process.env.RESEND_BASE_URL
    delete process.env.RESEND_API_KEY
  }
})

test('provider errors are readable in both shapes', async () => {
  // Must stay AFTER the test above: lib/email.ts reads RESEND_BASE_URL when
  // it loads, so that test has to be the one that loads it. providerErrorText
  // itself is pure, so the env it was loaded with makes no difference here.
  const { providerErrorText } = await import('../lib/email.ts')
  // Resend's shape
  assert.deepEqual(providerErrorText({ name: 'validation_error', message: 'Bad from' }), {
    name: 'validation_error',
    message: 'Bad from',
  })
  // FreeResend's shape — no name, no message, just `error` (+ `details`)
  assert.deepEqual(providerErrorText({ error: 'Domain not verified' }), {
    name: 'error',
    message: 'Domain not verified',
  })
  assert.deepEqual(providerErrorText({ error: 'Invalid API key' }), {
    name: 'error',
    message: 'Invalid API key',
  })
  assert.deepEqual(
    providerErrorText({ error: 'Invalid request data', details: ['Invalid from email', 'Expected array'] }),
    { name: 'error', message: 'Invalid request data: Invalid from email; Expected array' }
  )
  assert.deepEqual(providerErrorText({ error: 'Invalid request data', details: 'nope' }), {
    name: 'error',
    message: 'Invalid request data: nope',
  })
  // Nothing usable at all
  assert.deepEqual(providerErrorText({}), { name: 'error', message: 'send failed' })
})
