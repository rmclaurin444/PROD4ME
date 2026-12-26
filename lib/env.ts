/**
 * Environment check, run once when the server starts (instrumentation.ts).
 * Collects EVERY problem and fails with one clear message instead of failing
 * later on the first request that needs a variable.
 *
 *  - Missing required variables: production only.
 *  - Variables that are set but invalid (e.g. RESEND_BASE_URL): every
 *    environment, since they break the feature locally too.
 *
 * Optional variables (features turn off cleanly when missing):
 *   STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, TWILIO_ACCOUNT_SID,
 *   TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID, DEV_PANEL,
 *   NEXT_PUBLIC_STUDIO_ENABLED, R2_REGION, MEDIA_PROXY, R2_PUBLIC_URL,
 *   EMAIL_CHECK_URL (unset/"off" skips the
 *   signup email check; the check also fails open if the validator is down),
 *   RESEND_BASE_URL (unset = Resend; set = self-hosted FreeResend, see
 *   lib/email.ts), PLATFORM_FEE_PERCENT (default 12, 0–50; only the fallback
 *   for the dev panel fee setting — lib/platform-settings.ts),
 *   INSTANT_PAYOUTS_ENABLED (set to 1 to offer instant payouts),
 *   PAYOUT_DELAY_DAYS (optional, 0–31; holds payouts a few extra days)
 *
 * Conditionally required:
 *   - STRIPE_CONNECT_WEBHOOK_SECRET when STRIPE_SECRET_KEY is set
 *   - STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET when STRIPE_SECRET_KEY is set
 *     (the payout event destination, Prompt 18)
 *   - EMAIL_FROM must hold a parseable address when RESEND_BASE_URL is set
 *     (FreeResend rejects a From it can't read as a bare address)
 */
export const OPTIONAL_ENV = [
  'AUTH_GOOGLE_ID',
  'AUTH_GOOGLE_SECRET',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'STRIPE_CONNECT_WEBHOOK_SECRET',
  'STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET',
  'TWILIO_ACCOUNT_SID',
  'TWILIO_AUTH_TOKEN',
  'TWILIO_VERIFY_SERVICE_SID',
  'DEV_PANEL',
  'NEXT_PUBLIC_STUDIO_ENABLED',
  'R2_REGION',
  'MEDIA_PROXY',
  'R2_PUBLIC_URL',
  'EMAIL_CHECK_URL',
  'RESEND_BASE_URL',
  'PLATFORM_FEE_PERCENT',
  'INSTANT_PAYOUTS_ENABLED',
  'PAYOUT_DELAY_DAYS',
  'SUPPORT_EMAILS',
  'YOUTUBE_CLIENT_ID',
  'YOUTUBE_CLIENT_SECRET',
  'YOUTUBE_IMPORT_ENABLED',
  'YOUTUBE_IMPORT_APP_DISABLED',
  'BGUTIL_POT_BASE_URL',
  'BGUTIL_POT_SERVER_HOME',
  'YTDLP_PATH',
  'FFMPEG_PATH',
  'FFPROBE_PATH',
  'YTDLP_PROXY',
  'YTDLP_PLUGIN_DIRS',
  'YTDLP_JS_RUNTIMES',
  'YOUTUBE_PLAYER_CLIENT',
  'YOUTUBE_IMPORT_PROCESS_TIMEOUT_MS',
] as const

export const REQUIRED_ENV = [
  'DATABASE_URL',
  'AUTH_SECRET',
  'AUTH_TRUST_HOST',
  'R2_ENDPOINT',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_PRIVATE_BUCKET',
  'R2_PUBLIC_BUCKET',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'CRON_SECRET',
  'ADMIN_EMAILS',
] as const

function isSet(name: string): boolean {
  const value = process.env[name]
  return typeof value === 'string' && value.trim() !== ''
}

/** Names of required variables that are missing or empty. */
export function missingEnv(): string[] {
  const missing: string[] = REQUIRED_ENV.filter(name => !isSet(name))
  if (!isSet('APP_URL') && !isSet('RAILWAY_PUBLIC_DOMAIN')) {
    missing.push('APP_URL (or RAILWAY_PUBLIC_DOMAIN)')
  }
  // Prompt 17: with payments on, producer payout status comes from the
  // Stripe Connect webhook (its own endpoint and signing secret). Prompt 18:
  // payout lifecycle events come through a second, classic destination.
  if (isSet('STRIPE_SECRET_KEY')) {
    if (!isSet('STRIPE_CONNECT_WEBHOOK_SECRET')) {
      missing.push('STRIPE_CONNECT_WEBHOOK_SECRET (required when STRIPE_SECRET_KEY is set)')
    }
    if (!isSet('STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET')) {
      missing.push('STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET (required when STRIPE_SECRET_KEY is set)')
    }
  }
  return missing
}

/**
 * Extracts the bare address from a From header: `"PROD4ME <a@b.c>"` → `a@b.c`,
 * `a@b.c` → `a@b.c`. Returns null when there's no address to find.
 *
 * Lives here (a module with no imports) because both lib/email.ts and the
 * EMAIL_FROM check below need it. FreeResend validates `from` as a bare
 * address and then compares `from.split("@")[1]` with the verified domain,
 * so a display name has to be stripped before the request goes out — see
 * sendEmail() in lib/email.ts.
 */
export function bareAddress(from: string): string | null {
  const angled = from.match(/<([^<>]+)>\s*$/)
  const value = (angled ? angled[1] : from).trim()
  return /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(value) ? value : null
}

/**
 * EMAIL_FROM (Prompt 16): only checked when RESEND_BASE_URL is set, because
 * FreeResend — unlike Resend — refuses a From header it can't parse as a
 * single bare address, and refuses an address outside the domain verified in
 * its dashboard. The domain match can only be checked at send time; this
 * catches the unparseable and missing cases at startup.
 */
export function emailFromErrors(
  from = process.env.EMAIL_FROM,
  baseUrl = process.env.RESEND_BASE_URL
): string[] {
  if (!baseUrl || baseUrl.trim() === '') return []
  const value = from?.trim() ?? ''
  if (value === '') {
    return [
      'EMAIL_FROM is required when RESEND_BASE_URL is set — use an address on the domain you verified in FreeResend, e.g. "PROD4ME <no-reply@mail.prod4me.studio>"',
    ]
  }
  if (!bareAddress(value)) {
    return [
      'EMAIL_FROM must contain one email address — "PROD4ME <no-reply@mail.prod4me.studio>" or no-reply@mail.prod4me.studio (FreeResend cannot parse anything else)',
    ]
  }
  return []
}

/**
 * PLATFORM_FEE_PERCENT (Prompt 17, fallback for Prompt 19): optional, default
 * 12, a number 0–50. Only used when the PlatformSetting row is missing.
 */
export function platformFeeErrors(raw = process.env.PLATFORM_FEE_PERCENT): string[] {
  if (raw === undefined || raw.trim() === '') return []
  const value = Number(raw.trim())
  return Number.isFinite(value) && value >= 0 && value <= 50
    ? []
    : [`PLATFORM_FEE_PERCENT must be a number from 0 to 50 (got "${raw.trim().slice(0, 20)}")`]
}

/**
 * PAYOUT_DELAY_DAYS (Prompt 18): optional; when set it must be a whole number
 * 0–31 (Stripe caps delay_days at 31). Applied to automatic payout schedules
 * as `delay_days_override`.
 */
export function payoutDelayErrors(raw = process.env.PAYOUT_DELAY_DAYS): string[] {
  if (raw === undefined || raw.trim() === '') return []
  const value = Number(raw.trim())
  return Number.isInteger(value) && value >= 0 && value <= 31
    ? []
    : [`PAYOUT_DELAY_DAYS must be a whole number from 0 to 31 (got "${raw.trim().slice(0, 20)}")`]
}

/** INSTANT_PAYOUTS_ENABLED (Prompt 18): optional; when set it must be "1". */
export function instantPayoutsErrors(raw = process.env.INSTANT_PAYOUTS_ENABLED): string[] {
  if (raw === undefined || raw.trim() === '') return []
  return raw.trim() === '1' ? [] : [`INSTANT_PAYOUTS_ENABLED must be 1 or unset (got "${raw.trim().slice(0, 20)}")`]
}

/**
 * RESEND_BASE_URL (Prompt 16): when set, it must be an http(s) URL whose path
 * ends in /api with no trailing slash (the resend package appends /emails),
 * and RESEND_API_KEY must be a FreeResend key (frs_…).
 */
export function resendBaseUrlErrors(
  baseUrl = process.env.RESEND_BASE_URL,
  apiKey = process.env.RESEND_API_KEY
): string[] {
  if (!baseUrl || baseUrl.trim() === '') return []
  const value = baseUrl.trim()
  const errors: string[] = []
  let parsed: URL | null = null
  try {
    parsed = new URL(value)
  } catch {
    errors.push(`RESEND_BASE_URL is not a valid URL (expected e.g. http://freeresend.railway.internal:3000/api)`)
  }
  if (parsed) {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      errors.push('RESEND_BASE_URL must start with http:// or https://')
    }
    if (value.endsWith('/')) {
      errors.push('RESEND_BASE_URL must not end with a slash (use …/api, not …/api/)')
    } else if (!parsed.pathname.endsWith('/api') || parsed.search || parsed.hash) {
      errors.push('RESEND_BASE_URL must end in /api (e.g. http://freeresend.railway.internal:3000/api)')
    }
  }
  if (!apiKey || !apiKey.trim().startsWith('frs_')) {
    errors.push('RESEND_API_KEY must be a FreeResend key (frs_…) when RESEND_BASE_URL is set — unset RESEND_BASE_URL to use Resend')
  }
  return errors
}

/** Variables that are set but invalid (checked in every environment). */
export function invalidEnv(): string[] {
  return [...resendBaseUrlErrors(), ...emailFromErrors(), ...platformFeeErrors(), ...payoutDelayErrors(), ...instantPayoutsErrors()]
}

/**
 * Server startup hook (instrumentation.ts, Node runtime only): prints the
 * problem list once and exits so Railway marks the deploy failed.
 */
export function enforceProductionEnv(): void {
  try {
    assertProductionEnv()
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  }
}

/**
 * Throws one error listing every invalid variable (any environment) and every
 * missing required variable (production only).
 */
export function assertProductionEnv(): void {
  const invalid = invalidEnv()
  const missing = process.env.NODE_ENV === 'production' ? missingEnv() : []
  if (invalid.length === 0 && missing.length === 0) return
  const lines: string[] = []
  if (missing.length > 0) {
    lines.push(`PROD4ME cannot start: ${missing.length} required environment variable(s) missing:`)
    lines.push(...missing.map(name => `  - ${name}`))
  }
  if (invalid.length > 0) {
    lines.push(`PROD4ME cannot start: ${invalid.length} environment variable problem(s):`)
    lines.push(...invalid.map(problem => `  - ${problem}`))
  }
  lines.push(
    'Set them on the Railway web or worker service (Variables tab) or in .env, then redeploy. See .env.example and DEPLOY.md.',
  )
  throw new Error(lines.join('\n'))
}
