/**
 * Canonical email normalization: trim whitespace, lowercase. Every email
 * write AND every email lookup goes through this, so the case-sensitive
 * unique index on "User".email acts as a case-insensitive guarantee
 * ("Test@Gmail.com " and "test@gmail.com" are the same account).
 *
 * Sibling of normalizeUsername / normalizePhone (lib/username.ts).
 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}
