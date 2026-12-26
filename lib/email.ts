import { Resend } from 'resend'
import { bareAddress } from './env.ts'

/**
 * Email via the Resend API. Without RESEND_API_KEY in non-production, emails
 * are logged to the console instead of sent (matching the old devLink
 * pattern); in production a missing key throws so failures are loud.
 *
 * Provider switch (Prompt 16), environment variables only:
 *   RESEND_BASE_URL unset → Resend (https://api.resend.com)
 *   RESEND_BASE_URL=http://freeresend.railway.internal:3000/api
 *                         → self-hosted FreeResend (Amazon SES), which speaks
 *                           the same API (POST {base}/emails) with an frs_ key.
 * The resend package (v6) accepts a `baseUrl` option and appends `/emails`
 * itself; lib/env.ts validates the URL/key combination at startup.
 *
 * The two services do NOT accept the same request body. Resend takes `to` as
 * a string or an array and allows a display name in `from`; FreeResend
 * validates the body with zod (`src/app/api/emails/route.ts`) and requires
 * `to` to be an ARRAY and `from` to be a BARE address — a display name is
 * rejected with 400 "Invalid request data", and its own From-domain check
 * (`from.split("@")[1]`) would read the domain as "mail.example.com>"
 * anyway. sendEmail() therefore always sends `to` as an array (which Resend
 * also accepts) and strips the display name when the target is FreeResend.
 */

const apiKey = process.env.RESEND_API_KEY
const baseUrl = process.env.RESEND_BASE_URL?.trim() || undefined
const client = apiKey ? new Resend(apiKey, baseUrl ? { baseUrl } : undefined) : null

export type EmailProvider = 'resend' | 'freeresend'

/** Which service the API calls go to — derived from RESEND_BASE_URL. */
export function emailProviderLabel(): EmailProvider {
  return baseUrl ? 'freeresend' : 'resend'
}

export function emailEnabled(): boolean {
  return client !== null
}

export type EmailContent = {
  to: string
  subject: string
  heading: string
  lines: string[]
  ctaLabel?: string
  link?: string
  /** Prompt 15: details table, as [label, value] pairs (plain text, escaped) */
  rows?: [string, string][]
  /** Highlighted note above the button, e.g. the Stripe test-mode line (plain text) */
  notice?: string
  /** Small print below the button; may contain HTML (built from escaped values) */
  footerHtml?: string
  /** Resend-only: replies go straight back to the sender (feedback notifications). */
  replyTo?: string
}

/** Escapes text for safe interpolation into email HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Replaces anything shaped like an email address with "[address]". */
export function redactEmails(text: string): string {
  return text.replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g, '[address]')
}

function rowsHtml(rows: [string, string][]): string {
  const cells = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#666;font-size:13px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td>` +
        `<td style="padding:6px 0;font-size:13px;font-weight:bold;vertical-align:top">${escapeHtml(value)}</td></tr>`
    )
    .join('')
  return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:12px 0;border-top:1px solid #ddd;border-bottom:1px solid #ddd">${cells}</table>`
}

export function templateHtml({ heading, lines, ctaLabel, link, rows, notice, footerHtml }: EmailContent): string {
  return [
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#f5f5f5;border-radius:16px">',
    `<h1 style="font-size:20px;margin:0 0 8px">PROD<span style="color:#65a30d">4</span>ME</h1>`,
    `<h2 style="font-size:18px;margin:0 0 12px">${heading}</h2>`,
    ...lines.map(line => `<p style="font-size:14px;line-height:1.5;margin:0 0 10px">${line}</p>`),
    rows && rows.length > 0 ? rowsHtml(rows) : '',
    notice
      ? `<p style="font-size:13px;line-height:1.4;margin:12px 0;padding:10px 12px;background:#fff;border:1px solid #ddd;border-radius:10px">${escapeHtml(notice)}</p>`
      : '',
    link && ctaLabel
      ? `<p style="margin:16px 0"><a href="${link}" style="display:inline-block;background:#000;color:#fff;padding:12px 24px;border-radius:12px;text-decoration:none;font-weight:bold;font-size:14px">${ctaLabel}</a></p>`
      : '',
    footerHtml ? `<p style="font-size:12px;line-height:1.5;color:#666;margin:12px 0 0">${footerHtml}</p>` : '',
    '<p style="font-size:11px;color:#888;margin:16px 0 0">PROD4ME — Your sound. Your terms.</p>',
    '</div>',
  ]
    .filter(Boolean)
    .join('')
}

export const DEFAULT_EMAIL_FROM = 'PROD4ME <onboarding@resend.dev>'

/**
 * The two providers report failures in different shapes, and the resend
 * package passes whichever one it got through untouched:
 *   Resend      → { name: "validation_error", message: "..." }
 *   FreeResend  → { error: "Domain not verified", details?: [...] }
 * Reading only `name`/`message` turns every FreeResend failure into
 * "error: send failed", which hides exactly the messages you need while
 * setting SES up ("Domain not verified", "Invalid API key").
 */
type ProviderError = {
  name?: string
  message?: string
  /** Resend only: the HTTP status (403 for a refused sender). */
  statusCode?: number | null
  error?: string
  details?: unknown
}

/** Best available name and message from either provider's error body. */
export function providerErrorText(error: ProviderError): { name: string; message: string } {
  const name = error.name?.trim() || 'error'
  if (error.message?.trim()) return { name, message: error.message.trim() }

  const parts: string[] = []
  if (error.error?.trim()) parts.push(error.error.trim())
  if (error.details !== undefined && error.details !== null) {
    parts.push(
      Array.isArray(error.details)
        ? error.details.map(String).join('; ')
        : typeof error.details === 'string'
          ? error.details
          : JSON.stringify(error.details)
    )
  }
  return { name, message: parts.length > 0 ? parts.join(': ') : 'send failed' }
}

/**
 * The From header to send, per provider.
 *
 * Resend gets EMAIL_FROM unchanged, so mail keeps the "PROD4ME" display name.
 * FreeResend only accepts a bare address, so the display name is stripped;
 * mail sent through SES then shows the address alone in the inbox. (To keep
 * the display name there, the `from` field in `sendEmailSchema` of your
 * FreeResend fork has to accept it — see DEPLOY.md 5c.)
 *
 * Throws rather than sending a From that FreeResend will reject with a 400
 * that reads as a generic "Invalid request data". lib/env.ts makes the same
 * check at startup, so this only fires if EMAIL_FROM changed since boot.
 */
export function fromHeader(provider: EmailProvider = emailProviderLabel()): string {
  const configured = process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM
  if (provider !== 'freeresend') return configured
  const address = bareAddress(configured)
  if (!address) {
    throw new Error(
      'EMAIL_FROM must contain one email address to send through FreeResend (e.g. "PROD4ME <no-reply@mail.prod4me.studio>")'
    )
  }
  return address
}

export type SendEmailResult = {
  sent: boolean
  id: string | null
  /** The From header the provider accepted (set when sent). */
  from?: string
  /** True when EMAIL_FROM was refused and the dev fallback sender was used. */
  fallback?: boolean
}

/**
 * Why Resend refused the sender, when it did:
 *   domain_not_verified → "The prod4me.com domain is not verified. Please, add
 *                          and verify your domain on https://resend.com/domains"
 *   key_not_allowed     → "This API key is not authorized to send emails from
 *                          prod4me.com", or "The associated domain with your
 *                          API key is not verified …" — the domain may well
 *                          be verified; the key is scoped to another domain
 *                          or belongs to another Resend team.
 * Anything else (bad recipient, quota, invalid key …) returns null: a
 * different sender would not help.
 */
export type SenderRejection = { kind: 'domain_not_verified' | 'key_not_allowed'; domain: string | null }

export function senderRejection(error: ProviderError, from?: string): SenderRejection | null {
  const message = error.message ?? ''
  const fallbackDomain = (from ? bareAddress(from) : null)?.split('@')[1] ?? null
  const keyScope = message.match(/api key is not authorized to send (?:emails )?from\s+([^\s.,;:'"]+(?:\.[^\s.,;:'"]+)+)/i)
  if (keyScope) return { kind: 'key_not_allowed', domain: keyScope[1] ?? fallbackDomain }
  // A key restricted to one domain, where that domain is not verified in the
  // key's team: "The associated domain with your API key is not verified.
  // Please, create a new API key with full access or with a verified domain."
  if (/associated domain with your api key is not verified/i.test(message)) {
    return { kind: 'key_not_allowed', domain: fallbackDomain }
  }
  const unverified = message.match(/(?:the\s+)?([^\s,;:'"]+\.[^\s,;:'"]+)\s+domain is not verified/i)
  if (unverified || /domain is not verified/i.test(message)) {
    return { kind: 'domain_not_verified', domain: unverified?.[1] ?? fallbackDomain }
  }
  return null
}

/** The Error thrown for a provider failure, readable and free of addresses. */
function providerFailure(provider: EmailProvider, error: ProviderError, from: string): Error {
  const providerName = provider === 'freeresend' ? 'FreeResend' : 'Resend'
  const { name, message } = providerErrorText(error)
  const rejection = provider === 'resend' ? senderRejection(error, from) : null
  let hint = ''
  if (rejection?.kind === 'key_not_allowed') {
    hint =
      ` — the RESEND_API_KEY is not allowed to send from ${rejection.domain ?? 'the EMAIL_FROM domain'}: ` +
      'give the key full or sending access to that domain in Resend, or create a new key in the team where the domain is verified'
  } else if (rejection?.kind === 'domain_not_verified') {
    hint = ` — EMAIL_FROM must use a domain verified in Resend (${rejection.domain ?? 'the EMAIL_FROM domain'} is not)`
  }
  // Provider messages can quote the recipient (e.g. the SES sandbox's "Email
  // address is not verified … x@y.com"); callers log this error, so strip
  // addresses to keep them out of the logs.
  return new Error(`${providerName} error: ${name}: ${redactEmails(message)}${hint}`)
}

export type OutgoingEmail = { to: string[]; subject: string; html: string; replyTo?: string }
export type SendFn = (
  payload: OutgoingEmail & { from: string }
) => Promise<{ data: { id: string } | null; error: ProviderError | null }>

/**
 * One send, plus the development sender fallback.
 *
 * Outside production, when Resend refuses EMAIL_FROM's sender (domain not
 * verified, or the API key may not send from it), the same message is sent
 * once more from DEFAULT_EMAIL_FROM (onboarding@resend.dev). Resend only
 * delivers that sandbox sender's mail to the account owner's own address and
 * to *@resend.dev test addresses, so this keeps local checks working; it is
 * not a way to mail real users. Production never falls back: it throws the
 * refusal with what to fix. FreeResend is never retried (it has no sandbox
 * sender). If the retry is refused too, both messages are thrown — no loop.
 */
export async function deliverEmail(opts: {
  send: SendFn
  provider: EmailProvider
  from: string
  production: boolean
  message: OutgoingEmail
}): Promise<SendEmailResult> {
  const { send, provider, from, production, message } = opts
  const first = await send({ ...message, from })
  if (!first.error) return { sent: true, id: first.data?.id ?? null, from, fallback: false }

  const firstError = providerFailure(provider, first.error, from)
  const canFallBack =
    provider === 'resend' &&
    !production &&
    senderRejection(first.error, from) !== null &&
    bareAddress(from) !== bareAddress(DEFAULT_EMAIL_FROM)
  if (!canFallBack) throw firstError

  console.warn(
    `[email:dev] ${firstError.message}. Retrying once from ${DEFAULT_EMAIL_FROM} ` +
      '(development only; Resend delivers that sender only to the account owner and *@resend.dev).'
  )
  const retry = await send({ ...message, from: DEFAULT_EMAIL_FROM })
  if (retry.error) {
    const retryError = providerFailure(provider, retry.error, DEFAULT_EMAIL_FROM)
    throw new Error(`${firstError.message}; the fallback from ${DEFAULT_EMAIL_FROM} was refused too: ${retryError.message}`)
  }
  return { sent: true, id: retry.data?.id ?? null, from: DEFAULT_EMAIL_FROM, fallback: true }
}

/** Sends an email when Resend is configured; otherwise logs it in dev. */
export async function sendEmail(content: EmailContent): Promise<SendEmailResult> {
  const html = templateHtml(content)
  // Development logs every message, and its link, to the server console —
  // even when a provider IS configured. Dev accounts routinely use addresses
  // no provider can deliver to (made-up domains like artist@test.com, or
  // Resend's sandbox sender, which only delivers to the account owner).
  // This used to be logged only when RESEND_API_KEY was absent, so with a key
  // set the send failed, callers swallowed the error, and the verification
  // link was lost — leaving the account impossible to verify locally.
  if (process.env.NODE_ENV !== 'production') {
    console.info(
      `[email:dev] to=${content.to} subject="${content.subject}" link=${content.link ?? '(none)'}`
    )
  }
  if (!client) {
    if (process.env.NODE_ENV !== 'production') return { sent: false, id: null }
    throw new Error('RESEND_API_KEY is required in production')
  }
  const provider = emailProviderLabel()
  const resend = client
  // Resend reports failures in the result instead of throwing — deliverEmail
  // surfaces them so callers (and the send-once markers in lib/emails/send.ts)
  // see them.
  return deliverEmail({
    send: payload => resend.emails.send(payload),
    provider,
    from: fromHeader(provider),
    production: process.env.NODE_ENV === 'production',
    message: {
      // Always an array: required by FreeResend, accepted by Resend.
      to: [content.to],
      subject: content.subject,
      html,
      // replyTo is a Resend feature; FreeResend's zod schema is strict — never
      // send it there.
      ...(content.replyTo && provider === 'resend' ? { replyTo: content.replyTo } : {}),
    },
  })
}

export const EMAIL_TEMPLATES = {
  verifyEmail: (link: string) => ({
    subject: 'Verify your PROD4ME email',
    heading: 'Verify your email',
    lines: ['Welcome to PROD4ME. Open the link below to start using the app.'],
    ctaLabel: 'Verify email',
    link,
  }),
  confirmEmailChange: (link: string, pendingEmail: string) => ({
    subject: 'Confirm your new PROD4ME email',
    heading: 'Confirm your new email',
    lines: [`A change to <b>${pendingEmail}</b> was requested on your PROD4ME account. Open the link to confirm it.`],
    ctaLabel: 'Confirm new email',
    link,
  }),
  passwordChanged: () => ({
    subject: 'Your PROD4ME password was changed',
    heading: 'Password changed',
    lines: ['Your PROD4ME password was just changed. If this wasn’t you, reset your password immediately.'],
  }),
  passwordSet: () => ({
    subject: 'A password was added to your PROD4ME account',
    heading: 'Password set',
    lines: [
      'A password was added to your PROD4ME account. You can now sign in with email, username, or phone and change sensitive account settings.',
      'If this wasn’t you, contact support immediately.',
    ],
  }),
  googleDisconnected: () => ({
    subject: 'Google sign-in was disconnected from PROD4ME',
    heading: 'Google sign-in disconnected',
    lines: [
      'The Google account was disconnected from your PROD4ME account. You can reconnect it anytime from Settings → Connected accounts.',
      'If this wasn’t you, change your password immediately.',
    ],
  }),
  emailChanged: (oldEmail: string) => ({
    subject: 'Your PROD4ME email was changed',
    heading: 'Email changed',
    lines: [
      `Your PROD4ME account email was changed from <b>${oldEmail}</b>. Sign in with the new address from now on.`,
      'If this wasn’t you, contact support immediately.',
    ],
  }),
  emailVerifiedBySupport: (userMessage?: string) => ({
    subject: 'Your PROD4ME email was verified by support',
    heading: 'Email verified',
    lines: [
      'Our support team reviewed your verification evidence and marked your email address as verified.',
      ...(userMessage ? [escapeHtml(userMessage)] : []),
    ],
  }),
  accountSuspended: (userMessage?: string) => ({
    subject: 'Your PROD4ME account was suspended',
    heading: 'Account suspended',
    lines: [
      'Your PROD4ME account has been suspended. You cannot sign in or publish content while the suspension is active.',
      ...(userMessage ? [escapeHtml(userMessage)] : []),
      'Contact support@prod4me.com if you have questions.',
    ],
  }),
  accountUnsuspended: (userMessage?: string) => ({
    subject: 'Your PROD4ME account was restored',
    heading: 'Account restored',
    lines: [
      'Your PROD4ME account suspension has been lifted. You can sign in again.',
      ...(userMessage ? [escapeHtml(userMessage)] : []),
    ],
  }),
  forcedLogout: () => ({
    subject: 'You were signed out of PROD4ME',
    heading: 'Signed out for security',
    lines: ['Support ended your active sessions. Sign in again to continue using PROD4ME.'],
  }),
  beatRemoved: (title: string, userMessage?: string) => ({
    subject: 'A PROD4ME beat was removed',
    heading: 'Beat removed',
    lines: [
      `Your beat <b>${escapeHtml(title)}</b> was removed from public view by support. Your payment and license records remain intact.`,
      ...(userMessage ? [escapeHtml(userMessage)] : []),
      'Contact support@prod4me.com if you have questions.',
    ],
  }),
  beatRestored: (title: string) => ({
    subject: 'A PROD4ME beat was restored',
    heading: 'Beat restored',
    lines: [`Your beat <b>${escapeHtml(title)}</b> is visible again.`],
  }),
  commentRemoved: (beatTitle: string, userMessage?: string) => ({
    subject: 'A PROD4ME comment was removed',
    heading: 'Comment removed',
    lines: [
      `Your comment on <b>${escapeHtml(beatTitle)}</b> was removed by support.`,
      ...(userMessage ? [escapeHtml(userMessage)] : []),
      'Contact support@prod4me.com if you have questions.',
    ],
  }),
  commentRestored: (beatTitle: string) => ({
    subject: 'A PROD4ME comment was restored',
    heading: 'Comment restored',
    lines: [`Your comment on <b>${escapeHtml(beatTitle)}</b> is visible again.`],
  }),
}
