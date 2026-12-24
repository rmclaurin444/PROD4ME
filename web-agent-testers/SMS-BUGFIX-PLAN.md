# PROD4ME — SMS / phone verification fix plan

Created 23 December 2026 from the four-persona test pass in `web-agent-testers/REPORT-sms.md`.

**Status 23 December 2026:** implemented and verified locally; see `web-agent-testers/SMS-FIX-VERIFICATION.md`. Remaining external check: Twilio staging with real test credentials.

Goal: make phone verification correct in both dev fallback and Twilio Verify mode, with bounded retries, safe token lifecycle, clear recoverable UI, and accessible keyboard/mobile behavior.

## Priority summary

| Priority | Fix | Source / evidence |
|---|---|---|
| P0 | Twilio verify branch must run before any dev-token check | `verify/route.ts:45-57` vs `:75-83`; every production code rejected |
| P0 | Count failed verification attempts per token; don't count code requests | `verify/route.ts:45-61`; Arjun lockout |
| P1 | Only advance UI stage after a successful API call | `settings.tsx:188-209`, `:625-635`, `:654-661`; Tom/Paul |
| P1 | Inline phone errors + stay on code screen after wrong code; show local status | `settings.tsx:274-275`, `:609-668`; all personas |
| P1 | Add resend/back/change-number + destination number; reset stale devCode | `settings.tsx:609-668` |
| P1 | Invalidate old tokens on new request/phone change/remove; verify latest only | `phone/route.ts:69-78`, `:124-127`; `verify/route.ts:63-73` |
| P1 | Send Twilio before mutating saved phone; map Twilio errors | `phone/route.ts:61-66`; no error handling |
| P1 | Add failed-attempt field/schema migration | `prisma/schema.prisma` `VerificationToken` |
| P2 | Remove always-true dev fallback check; use crypto random dev codes | `lib/sms.ts:26`, `:42-43` |
| P2 | Consolidate Twilio configuration helper; read env at call time | `lib/sms.ts:11-13`, `verify/route.ts:99-105` |
| P2 | UX/a11y: visible labels, placeholder clipping, Remove contrast, focus management | Tom 2.03:1, Arjun clipping, Paul focus loss |

## Phase 1 — Backend correctness and security

### 1.1 Consolidate SMS/Twilio helpers (`lib/sms.ts`)

- Add `twilioConfigured(): boolean` reading `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` at call time (not module-level constants).
- Keep `phoneEnabled()` as `twilioConfigured() || process.env.NODE_ENV !== 'production'`.
- Make `startPhoneVerification` return a clear result or let callers catch a typed error; do not silently fall back to dev when partial Twilio config is present in production.
- Remove the tautological dev branch in `checkPhoneVerification`; if Twilio is not configured, return `false` or throw a configuration error, never `true`.
- Replace `Math.random()` with `crypto.randomInt(0, 1_000_000)` padded to 6 digits.
- For the dev hash, prefer `createHmac('sha256', process.env.AUTH_SECRET ?? ...)` or add a per-token random salt; at minimum keep it dev-only and add tests.

### 1.2 Fix verification route ordering (`app/api/account/phone/verify/route.ts`)

- Validate session, phone, and 6-digit code format first.
- Branch first on `twilioConfigured()`:
  - Call `checkPhoneVerification(user.phone, code)`.
  - On `approved`: update `phoneVerifiedAt` and return `{ ok: true }`. No `PHONE_VERIFY` token lookup or count.
  - On pending/incorrect: return 400 `Incorrect or expired code` and do not clear phone.
  - Catch Twilio errors: map invalid/expired code to 400, rate-limit/provider failure to 429/502 with a safe message; log provider code without exposing secrets.
- Dev fallback branch:
  - Find the **latest** active token for `(userId, kind: PHONE_VERIFY, target: user.phone)` ordered by `createdAt desc`, `usedAt: null`, `expiresAt > now`.
  - If none: return 400 `No verification in progress — request a new code.`
  - Enforce max 5 failed attempts on that token; when `attempts >= 5`, return 429 `Too many attempts — request a new code.` Even if the next code is correct.
  - Compare `devCodeHash(user.phone, code)` in an atomic/transactional flow; on mismatch increment `attempts` and return 400 `Incorrect code` without changing phone verification.
  - On match: mark token `usedAt`, invalidate all other `PHONE_VERIFY` tokens for the user, set `phoneVerifiedAt`.
- Do not let a correct code be blocked by previous code requests.

### 1.3 Fix phone add/change/remove route (`app/api/account/phone/route.ts`)

- Add `attempts Int @default(0)` to `VerificationToken` via Prisma migration; add/verify index for active phone tokens if needed.
- `POST /api/account/phone`:
  1. Validate password, phone format, duplicate phone (catch Prisma `P2002` unique race as 400 duplicate).
  2. Twilio mode: request verification from Twilio **before** updating `user.phone`; only after success update `user.phone`, clear `phoneVerifiedAt`, and invalidate old `PHONE_VERIFY` tokens. On Twilio failure return 502/429 and keep old phone untouched.
  3. Dev mode: apply a resend cooldown (e.g. 30–60 seconds) and hourly cap, invalidate previous `PHONE_VERIFY` tokens for this user/phone, then create one new token with 10-minute expiry and return `devCode` only when `NODE_ENV !== 'production'`.
- `DELETE /api/account/phone`:
  - In the same transaction, clear `phone`/`phoneVerifiedAt` and mark all user `PHONE_VERIFY` tokens used (or delete them).
  - Ensure an unused code from before removal cannot work after re-adding the same number.
- `startPhoneVerification` failure must not leave an account half-changed.

### 1.4 Regression tests (Vitest)

Add route/unit coverage in `lib/` or `app/api/account/phone/**/*.test.ts` (mock Prisma and `twilio`):

- Twilio configured: `verify` calls Twilio even with zero DB `PHONE_VERIFY` tokens.
- Twilio check approved → sets `phoneVerifiedAt`; rejected/expired/provider error mapped correctly.
- Dev: wrong code keeps phone unverified, increments attempts, allows retry; 6th attempt returns 429; requesting 6 codes does not lock a fresh correct code.
- Dev: new request invalidates old code; remove invalidates old code; re-add + old unused code rejected.
- Twilio start failure leaves existing phone and verified state unchanged.
- Duplicate phone unique race returns 400, not 500.
- `checkPhoneVerification` unconfigured fallback never returns true.

## Phase 2 — Settings UI fixes (`components/app/settings.tsx`)

### 2.1 Fix stage transitions

- Change `call()` or handlers so stage changes only happen on success, e.g.:
  - `const data = await call(...); if (!data) return; setPhoneStage('code')` for add/change.
  - For verify: `const data = await call(...); if (!data) return; setPhoneStage('idle')` (and clear `phoneCode`).
- Wrong password/invalid phone must leave the user on the number/password form.
- Wrong code must leave the user on the code form with the code input editable (clear or select the bad code, do not silently return to add form).

### 2.2 Inline feedback and state clarity

- Add a phone-section-local error/success message (`phoneError`, `phoneInfo`) instead of relying only on the top-of-page toast.
- Render a persistent `Unverified`/`Verified` badge and current number inside the Phone section, not only in the Account row at top.
- Do not show a verified-looking change/remove layout while the number is unverified; keep code-entry state visible until verified or cancelled.
- Clear `devCode` on new request/cancel/remove; never show a previous code after a failed request.

### 2.3 Recovery controls and destination

- In code stage show: "Code sent to `{targetPhone}`", dev-code hint in non-production, six-digit input, `Verify phone`, `Resend code`, and `Back`/`Change number`/`Cancel`.
- Reset code stage and errors when Settings closes/reopens or number changes.
- Optional: show remaining expiry / allow requesting a new code after cooldown.

### 2.4 Accessibility and mobile polish

- Add persistent visible labels (or clear accessible labels) for phone, current password, code, and remove-password fields. Keep placeholders short enough not to clip on 320–390px widths.
- Fix dark/light `Remove` button contrast to >= 4.5:1 (Tom measured 2.03:1).
- Move focus deliberately: focus code input when entering code stage; focus inline error or code input after wrong code; focus phone field/status after success/back. Fix Paul's lost-focus/skip-to-remove-password issue.
- Keep controls >= 24x24; verify mobile no horizontal scroll/overlap.

## Phase 3 — Verification and rollout

1. Run Vitest suite (`pnpm test`) with new route/helper tests.
2. Run saved Playwright SMS tests with the wat environment and updated app:
   - Existing files: `nadia-add-phone-verify`, `nadia-wrong-code-retry`, `nadia-old-code-after-readd`, `tom-phone-verify-happy`, `tom-phone-wrong-password`, `tom-phone-wrong-code-retry`, `tom-phone-invalid-number`, `arjun-phone-verify`, `arjun-wrong-code-rate-limit`, `arjun-code-screen-recovery`, `paul-phone-verify-keyboard`, `paul-phone-verify-errors`, plus sign-in specs.
   - Update known-bug expectations that are intentionally fixed; keep regression tests for new behavior.
3. Re-run persona checks for failed add, wrong code retry, rate limit, stale code, keyboard focus, mobile clipping, contrast.
4. Test Twilio-mode in staging with real Twilio Verify test credentials/trial number: send, approve, wrong code, expired code, provider failure, duplicate phone, resend limit. Confirm no `PHONE_VERIFY` token is required in Twilio mode.
5. Document required Twilio env vars in `.env.example`/deployment notes and confirm `phoneEnabled` hides phone in production when Twilio is absent.

## Acceptance checklist

- [ ] Production Twilio mode verifies a correct code and rejects an incorrect/expired code without any DB fallback token.
- [ ] Wrong password and invalid phone stay on add/change form with inline error.
- [ ] Wrong code stays on code form, shows inline error, retry works; no lost focus.
- [ ] Six failed guesses trigger 429; requesting multiple codes does not lock out a valid code.
- [ ] Resend/back/change-number work; destination number shown; old dev code cleared.
- [ ] Remove or new request invalidates old tokens; old unused code rejected after re-add.
- [ ] Twilio send failure leaves old phone and verification state intact.
- [ ] Phone section shows local verified/unverified state; success/error is visible where the user is working.
- [ ] Remove contrast >= 4.5:1; labels and placeholders readable at 320–390px; keyboard focus visible and ordered.
- [ ] Existing + new Vitest and Playwright regression tests pass.
