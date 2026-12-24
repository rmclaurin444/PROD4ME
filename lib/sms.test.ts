import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PHONE_CODE_TTL_MS,
  PHONE_MAX_ATTEMPTS,
  PHONE_MAX_SENDS_PER_WINDOW,
  PHONE_RESEND_COOLDOWN_MS,
  PHONE_SEND_WINDOW_MS,
  checkPhoneVerification,
  devCodeHash,
  partialTwilioConfigured,
  phoneEnabled,
  startPhoneVerification,
  twilioConfigured,
} from './sms'

const KEYS = [
  'NODE_ENV',
  'AUTH_SECRET',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_VERIFY_SERVICE_SID',
] as const

const env = process.env as Record<string, string | undefined>
const saved: Record<string, string | undefined> = {}

beforeEach(() => {
  for (const key of KEYS) {
    saved[key] = env[key]
    delete env[key]
  }
  env.NODE_ENV = 'development'
  env.AUTH_SECRET = 'test-secret'
})

afterEach(() => {
  vi.restoreAllMocks()
  for (const key of KEYS) {
    const value = saved[key]
    if (value === undefined) delete env[key]
    else env[key] = value
  }
})

function configureTwilio() {
  process.env.TWILIO_ACCOUNT_SID = 'AC_test'
  process.env.TWILIO_AUTH_TOKEN = 'token_test'
  process.env.TWILIO_VERIFY_SERVICE_SID = 'VA_test'
}

describe('sms configuration', () => {
  it('reads Twilio config at call time', () => {
    expect(twilioConfigured()).toBe(false)
    configureTwilio()
    expect(twilioConfigured()).toBe(true)
  })

  it('requires all three Twilio variables', () => {
    process.env.TWILIO_ACCOUNT_SID = 'AC_test'
    expect(twilioConfigured()).toBe(false)
    expect(partialTwilioConfigured()).toBe(true)
  })

  it('enables dev fallback outside production and hides phone in production without Twilio', () => {
    expect(phoneEnabled()).toBe(true)
    env.NODE_ENV = 'production'
    expect(phoneEnabled()).toBe(false)
    configureTwilio()
    expect(phoneEnabled()).toBe(true)
  })

  it('uses the agreed limit constants', () => {
    expect(PHONE_CODE_TTL_MS).toBe(10 * 60 * 1000)
    expect(PHONE_RESEND_COOLDOWN_MS).toBe(60 * 1000)
    expect(PHONE_SEND_WINDOW_MS).toBe(60 * 60 * 1000)
    expect(PHONE_MAX_SENDS_PER_WINDOW).toBe(5)
    expect(PHONE_MAX_ATTEMPTS).toBe(5)
  })
})

describe('dev phone verification', () => {
  it('returns a six-digit code outside production when Twilio is absent', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const result = await startPhoneVerification('+12025550101')
    expect(result.devCode).toMatch(/^\d{6}$/)
    expect(info).toHaveBeenCalledWith(expect.stringContaining('+12025550101'))
  })

  it('throws in production without Twilio', async () => {
    env.NODE_ENV = 'production'
    await expect(startPhoneVerification('+12025550101')).rejects.toThrow(
      'Phone verification is not configured'
    )
  })

  it('never accepts a dev code when Twilio is not configured', async () => {
    await expect(checkPhoneVerification('+12025550101', '123456')).resolves.toBe(false)
  })

  it('HMAC-hashes codes with AUTH_SECRET and varies by phone, code, and secret', () => {
    const base = devCodeHash('+12025550101', '123456')
    expect(base).toMatch(/^[a-f0-9]{64}$/)
    expect(devCodeHash('+12025550101', '123456')).toBe(base)
    expect(devCodeHash('+12025550101', '654321')).not.toBe(base)
    expect(devCodeHash('+12025550102', '123456')).not.toBe(base)
    process.env.AUTH_SECRET = 'other-secret'
    expect(devCodeHash('+12025550101', '123456')).not.toBe(base)
  })
})
