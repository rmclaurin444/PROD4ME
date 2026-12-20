# T01 review: Email sender fallback and check-email

Tests: `node --env-file=.env --env-file=.env.local --test scripts/email-provider.test.ts`: 14/14 pass. `npx tsc --noEmit` exits 0. The reviewer did not run check-email.ts and sent no email.

BLOCKING:
none

How the acceptance criteria hold up:
- **Fallback rules:** `deliverEmail` only retries when the provider is Resend, it is not production, `senderRejection` recognises the error, and the configured sender is not already the default sender. It retries exactly once. If the retry is also refused, it throws one error with both messages, so there is no loop.
- **Production and FreeResend:** production and FreeResend never retry. Each has a test that checks `calls.length === 1`. FreeResend is tested with both its own error shape and a Resend-shaped refusal.
- **The four required cases are all tested with a stubbed `send`:** rejection then fallback outside production, no fallback in production, no retry when the first send works, and FreeResend never retried. There are also tests for the key-scope message, for both senders being refused, and for other errors (such as 429) not being retried.
- **Criterion 2:** the test was wrong, not the code. `emailFromErrors(from = process.env.EMAIL_FROM, …)` uses default parameters, so passing `undefined` falls back to the real `EMAIL_FROM` from `.env.local`. The fix unsets the environment variables and restores them afterwards. The FreeResend test failed because it expected `{ sent: true }`, but `sendEmail` already returned an `id`. The test now expects `{ sent, id, from, fallback }`.
- **Criterion 4b:** the exact phrase "the RESEND_API_KEY is not allowed to send from <domain>: give the key full or sending access…" is in the thrown error and is asserted by a test. check-email.ts prints it through "Send failed: …".
- **Secrets:** the API key is never logged. Provider messages pass through `redactEmails` in both the thrown error and the dev warning. check-email.ts prints only the sender header and whether the fallback ran. The one caller that reads the result (`app/api/auth/resend-verification/route.ts`) returns only `sent`, so the new `from` and `fallback` fields don't reach clients.
- **README:** it says `EMAIL_FROM` must use a domain verified in Resend, explains the key-scope refusal and how to fix it, and limits the dev fallback to the account owner's address and `*@resend.dev`. It also states that production never falls back and FreeResend is never retried.

LATER:
- `senderRejection` decides only from the message text and ignores `statusCode`. Also requiring `statusCode === 403` (when present) would make it harder for an unrelated message to trigger a retry.
- The check against the default sender compares addresses case-sensitively. An `EMAIL_FROM` of "Onboarding@Resend.dev" would get one useless retry from the same sender (no loop). Comparing in lowercase would fix this.
- The test for both senders being refused puts the sandbox address `PROD4ME <onboarding@resend.dev>` into the error text, although `providerFailure` is documented as free of addresses. It isn't personal data, but the docstring and the behaviour disagree slightly.
- No test covers the wiring `production: process.env.NODE_ENV === 'production'` inside `sendEmail`. `deliverEmail` is only tested with an explicit flag. A small test with `NODE_ENV=production` and a fake Resend server refusing the sender would close that gap.
- interfaces.md describes `id?: string`, but the code has `id: string | null` (this predates T01). The spec should be updated to match.
- In check-email.ts, the branch for a sending-only key matches on `error.name === 'restricted_api_key'` or on message text. That's fine, but no test covers it.

Executor note: the real check-email run was refused by Resend because the owner's key is a sending-only key scoped to an unverified domain. On the second run the dev fallback send was accepted, but the delivery lookup was refused ("This API key is restricted to only send emails"). The owner must use a full-access key. The executor also ran scripts/emails.test.ts once against `prod4me` (self-cleaning fixtures; 0 leftovers counted).
