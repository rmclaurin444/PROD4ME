# PROD4ME — SMS / phone verification fix verification

Implemented 23 December 2026 from `web-agent-testers/SMS-BUGFIX-PLAN.md`.

## What changed

- **Schema migration** `20261223200000_phone_verification_hardening`
  - Adds `User.pendingPhone` (`@unique`) so the verified phone stays active until the new code is approved.
  - Adds `VerificationToken.attempts` (default 0) for per-code failed-attempt tracking.
  - Replaces the old verification-token index with `[userId, kind, target, createdAt]`.
  - Invalidates legacy `PHONE_VERIFY` tokens once (new HMAC dev hash).
- **`lib/sms.ts`**
  - `twilioConfigured()`, `partialTwilioConfigured()`, `phoneEnabled()` read env at call time; partial Twilio config in production logs a warning once and hides phone.
  - `startPhoneVerification` uses `crypto.randomInt` for dev codes; `checkPhoneVerification` returns `false` instead of always-true fallback.
  - `devCodeHash` uses HMAC-SHA256 keyed by `AUTH_SECRET` (dev/test fallback only).
  - Shared limits: code TTL 10 min, resend cooldown 60 s, max 5 sends/hour/user+target, max 5 failed attempts/code.
- **`app/api/account/phone/route.ts`**
  - `POST` accepts `{ phone, currentPassword }` or `{ resend: true }`; stores only `pendingPhone`; enforces cooldown/hourly cap; catches Twilio failure with `502 Could not send verification code. Try again.` before mutating account state; catches duplicate phone races.
  - Twilio mode creates a used audit token for send-rate accounting only; no dev token is needed for verification.
  - Dev mode invalidates previous unused `PHONE_VERIFY` tokens and creates one active HMAC-hashed token; `devCode` returned only outside production.
  - `DELETE` supports `{ cancelPending: true }` (clears pending + invalidates tokens, leaves verified phone) and normal password-confirmed phone removal (clears phone/pending/tokens).
- **`app/api/account/phone/verify/route.ts`**
  - Branches on `twilioConfigured()` first; no `PHONE_VERIFY` token check in Twilio mode.
  - Twilio approved promotes `pendingPhone`; wrong/expired code → `400 Incorrect or expired code`; other provider errors → `502`.
  - Dev mode checks latest active token, locks after 5 failed guesses (`429 Too many attempts — request a new code.`), increments attempts, invalidates old tokens on success, promotes `pendingPhone`.
- **`app/api/account/route.ts`** returns `pendingPhone`.
- **`components/app/settings.tsx`**
  - `phoneStage` derived from persisted `pendingPhone` (reopen keeps code step; cancel/verify clears it).
  - Failed add/change stays on phone form; wrong code stays on code screen, clears/refocuses code input, inline error.
  - Added destination number, Resend code, Back/Cancel, local status/error messages, persistent labels, shorter remove placeholder, accessible Remove contrast, focus management (code input → phone input), and local verified/pending status.

## Tests added

- `lib/sms.test.ts`
- `app/api/account/phone/route.test.ts`
- `app/api/account/phone/verify/route.test.ts`
- `web-agent-testers/tests/sms-phone-fixed.spec.ts` — fixed-behavior Playwright spec (replaces reliance on old bug-recording specs for active regression).

## Verification run

- `pnpm test`: 11 files, 61 tests passed.
- `pnpm exec tsc --noEmit`: passed.
- `pnpm lint`: only pre-existing `.agents/skills/web-agent-testers/scripts/compile.ts:216` error (`react-hooks/rules-of-hooks`); no errors introduced by SMS changes.
- Browser verification against local dev server (`http://localhost:3000`) using Playwright with a test account:
  - wrong password → inline error, stays on form;
  - correct password → code screen with destination, dev code, Resend, Back;
  - code input auto-focused;
  - wrong code → inline error, stays on code screen, code cleared, focus restored;
  - correct code → verified, pending cleared, focus moves to phone input;
  - Back cancels pending, old verified phone remains;
  - resend/start within 60 s → inline cooldown error;
  - remove phone with password → local `Phone removed.` + `No phone added`.
  - Result: 10/10 checks passed.

## Post-fix web-agent retest

Retested 23 December 2026 with four fresh persona runs against the fixed local build (`web-agent-testers/runs/{nadia,tom,arjun,paul}/report.md`):

- **Nadia (Desktop Chrome):** passed wrong password inline, add/verify, wrong-code retry/focus, Back/Cancel keeping old verified phone, remove phone, old code rejected after remove/re-add.
- **Tom (iPhone SE):** passed wrong password, wrong code retry, alternate-number verify, local Verified/Phone removed states; Remove contrast measured 7.59:1. Remaining minor: remove placeholder clipped at 320 px (`Remove passwo`).
- **Arjun (Galaxy S24):** passed 5 wrong guesses inline, 6th attempt locked 429 (`Too many attempts — request a new code.` even with correct code), cooldown inline, alternate-number happy path, Back/Resend. Remaining minor: loading Add phone button temporarily had no accessible name while spinner shown.
- **Paul (Safari keyboard-only dark):** passed all SMS paths/contrast/focus (code input focus, wrong-code refocus, success focus to phone input). Found separate login-page bug: wrong password dropped focus.
- **Fixes after retest:**
  - phone loading buttons now carry stable `aria-label`s while spinner replaces label text;
  - remove-password placeholder shortened to `Password`;
  - login error now refocuses password field (`app/(auth)/login/login-form.tsx`), fixing Paul's wrong-password focus loss;
  - quick check confirmed login error refocuses Password.
- **History:** old raw reports archived in `web-agent-testers/history/sms-2026-12-23/reports/`; old phone specs copied to `history/sms-2026-12-23/tests/`. New persona specs/traces replace active ones.

## Twilio external setup

- Twilio console signed in via ego-lite browser; created Verify Service `PROD4ME Phone Verify`.
- Wrote `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` into gitignored `.env.local` (values not printed).
- Real Twilio-mode integration check in local app:
  - trial recipient `+12025550199` returns Twilio 403/21608 → app returns `502 Could not send verification code. Try again.`, inline error shown, no pending phone/code screen saved;
  - verify API with pending phone and no DB token reaches Twilio branch (not “No verification in progress”) → mapped `400 Incorrect or expired code`.
- **External blocker for real SMS happy path:** Twilio trial requires the recipient to be a verified tester. Add a real phone as verified tester under Twilio Console → Verify → Try out → Send a verification (or upgrade account), then real SMS code can be received/checked.

## Not locally verifiable

- Real Twilio Verify delivery/check path (no `TWILIO_*` credentials in local `.env`). Covered by mocked route tests; staging Twilio test credentials still required for end-to-end SMS check.

## History

- Original findings: `web-agent-testers/REPORT-sms.md` + raw reports/screenshots in `web-agent-testers/runs/{nadia,tom,arjun,paul}/report.md`.
- Fix plan: `web-agent-testers/SMS-BUGFIX-PLAN.md`.
- Test account phone numbers and `PHONE_VERIFY` tokens were reset after verification.
