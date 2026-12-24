import { createHmac, randomInt } from 'crypto'

/**
 * Twilio Verify for phone verification. Without the Twilio variables in
 * development, a 6-digit code is logged to the console and returned to the
 * caller to store as a PHONE_VERIFY token (10-minute expiry, max 5 attempts).
 * If Twilio is not configured in production, callers hide the phone field
 * entirely and keep phone login off.
 */

export const PHONE_CODE_TTL_MS = 10 * 60 * 1000
export const PHONE_RESEND_COOLDOWN_MS = 60 * 1000
export const PHONE_SEND_WINDOW_MS = 60 * 60 * 1000
export const PHONE_MAX_SENDS_PER_WINDOW = 5
export const PHONE_MAX_ATTEMPTS = 5

let warnedPartialTwilio = false

export function twilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_VERIFY_SERVICE_SID
  )
}

export function partialTwilioConfigured(): boolean {
  const values = [
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN,
    process.env.TWILIO_VERIFY_SERVICE_SID,
  ]
  const count = values.filter(Boolean).length
  return count > 0 && count < 3
}

export function phoneEnabled(): boolean {
  if (twilioConfigured()) return true
  if (process.env.NODE_ENV === 'production') {
    if (partialTwilioConfigured() && !warnedPartialTwilio) {
      warnedPartialTwilio = true
      console.warn(
        '[sms] Partial Twilio configuration in production; phone verification is disabled.'
      )
    }
    return false
  }
  return true
}

async function twilioClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID
  const token = process.env.TWILIO_AUTH_TOKEN
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID
  if (!sid || !token || !serviceSid) {
    throw new Error('Phone verification is not configured')
  }
  const client = (await import('twilio')).default(sid, token)
  return { client, serviceSid }
}

export async function startPhoneVerification(phone: string): Promise<{ devCode?: string }> {
  if (twilioConfigured()) {
    const { client, serviceSid } = await twilioClient()
    await client.verify.v2.services(serviceSid).verifications.create({
      to: phone,
      channel: 'sms',
    })
    return {}
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Phone verification is not configured')
  }
  const devCode = String(randomInt(0, 1_000_000)).padStart(6, '0')
  console.info(`[sms:dev] Twilio not configured — verification code for ${phone}: ${devCode}`)
  return { devCode }
}

export async function checkPhoneVerification(phone: string, code: string): Promise<boolean> {
  if (!twilioConfigured()) return false
  const { client, serviceSid } = await twilioClient()
  const result = await client.verify.v2.services(serviceSid).verificationChecks.create({
    to: phone,
    code,
  })
  return result.status === 'approved'
}

function devHashSecret(): string {
  const secret = process.env.AUTH_SECRET
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_SECRET is required for phone verification')
  }
  return 'dev-only-phone-verification'
}

export function devCodeHash(phone: string, code: string): string {
  return createHmac('sha256', devHashSecret()).update(`${phone}:${code}`).digest('hex')
}
