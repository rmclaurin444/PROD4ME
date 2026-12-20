# T01 · Email sender fallback and check-email (R01 of this run = base R12)

Goal: spec §1. Outside production, a send that Resend rejects because the sender
domain is not verified is retried once from `DEFAULT_EMAIL_FROM`. Production fails
with a clear error. `scripts/email-provider.test.ts` passes in full.

Owns (nothing else):
- `lib/email.ts`
- `scripts/check-email.ts`
- `scripts/email-provider.test.ts`
- `app/api/auth/resend-verification/route.ts` (only if the result shape needs it)
- `README.md`: only the email / `EMAIL_FROM` paragraphs

Acceptance:
1. The unit tests (stubbed, no network) cover four cases: rejection then fallback
   outside production; no fallback in production; no retry when the first send
   works; FreeResend is never retried. Read `node_modules/resend` for the error
   shape (`name`, `statusCode`, `message`).
2. Find out why the 2 existing tests fail ("EMAIL_FROM is only checked when
   RESEND_BASE_URL is set" and "sendEmail goes through FreeResend when
   RESEND_BASE_URL is set"). Fix the code or the test, whichever is wrong, and
   report which one and why.
3. `node --env-file=.env --env-file=.env.local --test scripts/email-provider.test.ts`:
   0 failures.
4. Real run (the only allowed real send, to `delivered@resend.dev` only):
   `node --env-file=.env --env-file=.env.local scripts/check-email.ts` prints which
   sender was used and whether the fallback ran, and ends with
   `Delivered: last_event=delivered`. If Resend also refuses
   `onboarding@resend.dev` for this account, report the exact message and stop with
   `DONE_WITH_NOTES`. Do not try other senders.
4b. Owner update: prod4me.com IS verified in their Resend account. The refusal
   "This API key is not authorized to send emails from prod4me.com" is therefore a
   key-scope problem (a sending-only key restricted to another domain, or a key
   from another Resend team). Treat that message as its own case: the thrown error
   (and the check-email output) must say "the RESEND_API_KEY is not allowed to send
   from <domain>: give the key full or sending access to that domain in Resend,
   or create a new key in the team where the domain is verified". A domain-scoped
   key cannot send from onboarding@resend.dev either, so the fallback may also be
   refused; report both messages, don't loop. If check-email still fails for that
   reason, finish with DONE_WITH_NOTES (owner must fix the key), not BLOCKED.
5. The README says `EMAIL_FROM` must use a domain verified in Resend, and what the
   dev fallback covers (only the account owner's address and `*@resend.dev`).
6. `npx tsc --noEmit` passes.
