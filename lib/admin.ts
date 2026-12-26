/**
 * Staff gate for the /admin support console and the testing-only /dev panel.
 *
 * `ADMIN_EMAILS` grants the full admin role. `SUPPORT_EMAILS` grants the
 * support role (read, verify with evidence, resend links, notes, triage).
 * Both are comma-separated allowlists, case-insensitive, entries trimmed.
 * An admin email also matches support privileges. Empty or unset means nobody
 * — fail closed.
 *
 * Staff access is deliberately NOT a `Role` enum value: PRODUCER/ARTIST stays
 * a permanent account role chosen at signup.
 */
export type StaffRole = 'ADMIN' | 'SUPPORT'

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw || raw.trim() === '') return []
  return raw
    .split(',')
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean)
}

/** True for full admins (`ADMIN_EMAILS`). Kept for existing callers. */
export function isAdmin(email: string | null | undefined): boolean {
  if (!email || email.trim() === '') return false
  return parseAllowlist(process.env.ADMIN_EMAILS).includes(email.trim().toLowerCase())
}

/** Staff role for an email, or null when the email is not an allowlisted staff member. */
export function staffRole(email: string | null | undefined): StaffRole | null {
  if (!email || email.trim() === '') return null
  const normalized = email.trim().toLowerCase()
  if (parseAllowlist(process.env.ADMIN_EMAILS).includes(normalized)) return 'ADMIN'
  if (parseAllowlist(process.env.SUPPORT_EMAILS).includes(normalized)) return 'SUPPORT'
  return null
}

export function isStaff(email: string | null | undefined): boolean {
  return staffRole(email) !== null
}
