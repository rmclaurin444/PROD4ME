/**
 * Prove the configured Resend account can deliver the real verification
 * template to Resend's delivered@resend.dev test address, then follow its
 * message id until Resend reports last_event === "delivered".
 *
 * Run:
 *   node --env-file=.env --env-file=.env.local scripts/check-email.ts
 *
 * Prints the sender Resend accepted and whether the development fallback
 * (lib/email.ts deliverEmail: EMAIL_FROM refused → one retry from
 * onboarding@resend.dev) ran.
 *
 * Needs a real RESEND_API_KEY (and EMAIL_FROM for a verified sender). Exits
 * non-zero with a readable reason if the key/sender is wrong, if FreeResend
 * is configured (it has no message lookup), or if delivery is not confirmed
 * within about 60 seconds. Never prints the API key.
 */
import { Resend } from 'resend'
import { EMAIL_TEMPLATES, emailEnabled, emailProviderLabel, sendEmail } from '../lib/email.ts'

const TEST_ADDRESS = 'delivered@resend.dev'
const TIMEOUT_MS = 60_000
const FAILED_EVENTS = new Set(['bounced', 'failed', 'complained', 'suppressed', 'canceled'])
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function main() {
  if (emailProviderLabel() === 'freeresend') {
    throw new Error(
      'RESEND_BASE_URL points at FreeResend, which offers no sent-message lookup. ' +
        'Unset RESEND_BASE_URL (and use a real Resend API key) to run this check.'
    )
  }
  if (!process.env.RESEND_API_KEY?.trim() || !emailEnabled()) {
    throw new Error('RESEND_API_KEY is not set — add a real Resend API key to .env.local or the environment.')
  }

  const link = 'https://example.com/verify-email?token=check-email-script'
  let result: Awaited<ReturnType<typeof sendEmail>>
  try {
    result = await sendEmail({
      to: TEST_ADDRESS,
      ...EMAIL_TEMPLATES.verifyEmail(link),
    })
  } catch (error) {
    throw new Error(`Send failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!result.sent || !result.id) {
    throw new Error('Resend did not return a message id; check RESEND_API_KEY and EMAIL_FROM.')
  }

  const messageId = result.id
  console.log(`Sent verification template to ${TEST_ADDRESS} (message id ${messageId})`)
  console.log(`Sender: ${result.from ?? '(unknown)'}`)
  console.log(
    result.fallback
      ? 'Fallback: yes (Resend refused EMAIL_FROM; sent from the dev sandbox sender instead, see the warning above)'
      : 'Fallback: no (EMAIL_FROM was accepted)'
  )
  const baseUrl = process.env.RESEND_BASE_URL?.trim() || undefined
  const resend = new Resend(process.env.RESEND_API_KEY, baseUrl ? { baseUrl } : undefined)
  const deadline = Date.now() + TIMEOUT_MS
  let lastEvent = 'unknown'
  let delay = 1000

  while (Date.now() < deadline) {
    const { data, error } = await resend.emails.get(messageId)
    if (error) {
      // A just-sent id can briefly return not-found; keep polling until deadline.
      const message = error.message || 'lookup failed'
      if (/not found|404/i.test(message)) {
        await sleep(delay)
        delay = Math.min(Math.round(delay * 1.5), 5000)
        continue
      }
      if (error.name === 'restricted_api_key' || /restricted to only send emails/i.test(message)) {
        // A sending-only key can send but not read messages back, so delivery
        // cannot be confirmed with it.
        throw new Error(
          `Lookup failed: ${message}. Resend accepted message id ${messageId}, but RESEND_API_KEY is a ` +
            'sending-only key, which cannot look up delivery. Run this check with a full-access key ' +
            '(or check the message in the Resend dashboard under Emails).'
        )
      }
      throw new Error(`Lookup failed: ${message}`)
    }
    lastEvent = data?.last_event ?? 'unknown'
    if (lastEvent === 'delivered') {
      console.log(`Delivered: last_event=delivered (message id ${messageId})`)
      return
    }
    if (FAILED_EVENTS.has(lastEvent)) {
      throw new Error(`Resend reported ${lastEvent} for message id ${messageId}`)
    }
    await sleep(delay)
    delay = Math.min(Math.round(delay * 1.5), 5000)
  }

  throw new Error(
    `Timed out after ${TIMEOUT_MS / 1000}s waiting for delivery (message id ${messageId}, last_event=${lastEvent}).`
  )
}

main().catch(error => {
  console.error(`check-email: ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
