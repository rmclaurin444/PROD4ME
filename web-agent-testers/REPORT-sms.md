# PROD4ME — Twilio SMS / phone verification test report

Tested 23 December 2026 on `http://localhost:3000` with four web agent testers:

- **nadia** — Desktop Chrome (1280x720, en-GB)
- **tom** — iPhone SE, WebKit (en-GB)
- **arjun** — Galaxy S24, Chromium (en-IN, high contrast)
- **paul** — Desktop Safari/WebKit (en-US, keyboard-only, dark mode)

Scope: Settings → Phone: add/change phone, request code, verify code, wrong password/phone/code, remove phone, stale-code lifecycle, rate limits, keyboard/mobile accessibility.

Environment note: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_VERIFY_SERVICE_SID` were not set locally. Testers exercised the dev SMS fallback (code shown in Settings + `PHONE_VERIFY` token). The production Twilio path was checked from source; it has a critical bug that the browsers could not exercise without credentials.

## Problems, most serious first

### 1. Production Twilio verification always fails before calling Twilio

- **Source-verified, critical.** `app/api/account/phone/verify/route.ts:45-57` counts `PHONE_VERIFY` tokens and returns `400 "No verification in progress — request a new code."` when the count is 0. That check runs **before** the `sid_configured()` Twilio branch at `:75-83`.
- In Twilio mode `POST /api/account/phone` returns `{}` from `startPhoneVerification` and **does not create a `PHONE_VERIFY` token** (`app/api/account/phone/route.ts:66-85`, `lib/sms.ts:19-24`), so the count is always 0.
- Result: every production SMS code is rejected before `checkPhoneVerification` runs.
- **Confidence:** sure, plain from source.

### 2. Rate limiting counts code requests, not failed attempts

- Observed by **arjun** (`runs/arjun/report.md`, screenshots `488.png`, `492.png`, `531.png`, `543.png`).
- `verify/route.ts:45-61` counts recent `PHONE_VERIFY` tokens. Each re-request creates a new token, but wrong code guesses do not increment any counter.
- Attempts 1–5 with wrong codes returned 400; attempt 6 returned 429 only because each retry had requested a new token. After 6 tokens in 10 minutes, even a fresh **correct** code returns 429 and re-requesting cannot clear it.
- Wrong guesses are effectively unlimited; normal users get locked out by requesting codes.
- **Confidence:** sure, reproduced.

### 3. Failed add/change jumps to an empty code screen

- Observed by **tom** (`244.png`, `276.png`) and **paul** (`1347.png`).
- On wrong current password (403) or invalid phone (400), the Phone section still changes to the 6-digit code screen, shows no dev code, and `Paul` loses keyboard focus.
- Cause: `call()` catches errors and returns `null` (`components/app/settings.tsx:188-209`), but the button handlers unconditionally run `.then(... setPhoneStage('code') ...)` (`:654-661`). `.then` runs on `null`.
- **Confidence:** sure, reproduced across two personas and source.

### 4. Wrong code destroys the retry form and hides the error

- Observed by **nadia** (`432.png`, `436.png`), **tom** (`257.png`, `259.png`), **arjun** (`488.png`, `492.png`), **paul** (`1383.png`).
- Submitting a wrong 6-digit code returns 400, then the Phone section immediately leaves the code screen and shows the number/change/remove layout with no code input. The stale entered code can remain on return.
- Cause: `settings.tsx:625-635` unconditionally runs `.then(() => setPhoneStage('idle'))` even when `call()` returned `null`.
- The only error message (`Incorrect code`) renders at the top of Settings (`settings.tsx:274-275`), roughly 1,300–1,400 px above the Phone form. The section itself shows no error and looks verified/changeable while the top account row still says `Unverified`.
- Retry requires re-entering the password and requesting a new code; Paul loses focus and the next Tab skips the code field.
- **Confidence:** sure, reproduced.

### 5. Code screen has no resend, back/change-number, destination, or expiry control

- Observed by **nadia** (`415.png`, `430.png`, `459.png`), **tom**, **arjun** (`553.png`, `563.png`), **paul** (`1297.png`, `1303.png`).
- The code view only has the code input, dev-code hint, `Verify phone`, plus the unrelated remove-password field/Remove button.
- It does not show which phone number the code was sent to, has no `Resend code`, no `Back`/`Change number`/`Cancel`, and closing/reopening Settings loses the code step.
- **Confidence:** sure.

### 6. Stale unused code survives remove/re-add and new code requests

- **Source-verified.** `POST /api/account/phone` creates a new `PHONE_VERIFY` token without invalidating older ones (`app/api/account/phone/route.ts:69-78`); `DELETE` clears the user's phone but leaves tokens (`:124-127`); verify matches any unused token for the user + current phone (`verify/route.ts:63-73`).
- If code A is requested, the phone is removed, then the same number is re-added and code B is requested, code A can still verify until its 10-minute expiry.
- Nadia's `old-code-after-readd` run did not expose this because her old code had already been consumed by an earlier successful verification; it did confirm consumed old codes are rejected.
- **Confidence:** sure from source; add an explicit regression test with an unused old code.

### 7. Twilio send failure after changing the saved phone leaves account inconsistent

- **Source-verified.** `POST /api/account/phone` updates `user.phone` and clears `phoneVerifiedAt` at `app/api/account/phone/route.ts:61-64`, then calls `startPhoneVerification(phone)` at `:66`.
- If Twilio returns an error (network, invalid number, trial restriction, rate limit), the request throws 500 but the account is left with the new unverified phone and the old verified phone is gone.
- Twilio errors from both start and check are not mapped to user-facing responses.
- **Confidence:** sure from source.

### 8. Broken dev helper and weak test hashing

- `lib/sms.ts:42-43`: `checkPhoneVerification` dev fallback compares `devCodeHash(phone, code) === devCodeHash(phone, code)`, which is always true. It is currently masked because the route only calls it when Twilio is configured, but it is a dangerous helper and will fail unit review.
- `lib/sms.ts:26` generates dev codes with `Math.random()` (not cryptographic); `devCodeHash` is an unsalted SHA-256 of a 6-digit code (`:46-48`).
- Twilio env vars are captured once at module load (`lib/sms.ts:11-13`) and Twilio configuration is duplicated in `verify/route.ts:99-105` instead of one helper.
- **Confidence:** sure from source.

### 9. Minor UX/accessibility issues

- **tom** (`255.png`): `Remove` button contrast measured **2.03:1**; remove-password placeholder clipped to `Current passwor`.
- **arjun** (`471.png`, `553.png`): remove-password placeholder clips to `Current password to re`; phone inputs rely only on placeholders, no persistent visible label.
- **nadia** (`417.png`, `421.png`): success message only at top of Settings; Phone section has no local verified badge/state.
- **paul**: focus is lost after entering the code step and after success; next Tab skips the code field to remove-password. Dark-mode contrast otherwise passed (`Phone verified.` 10.58:1, dev-code text 7.59:1 but only 11px). No unlabeled or sub-24px controls flagged.

## What worked well

- Happy path succeeded on desktop, iPhone SE, Galaxy S24, and keyboard-only Safari: add number with password, use dev code, verify; top account row shows number + `Verified`.
- Password confirmation is required for add/change and remove; removing the verified number left the correct add form.
- Consumed old codes were rejected after remove/re-add; dev-code hint was clear in dev mode.
- Arjun's controls passed target-size/name checks; Paul completed the flow keyboard-only.

## Saved Playwright tests

- `web-agent-testers/tests/nadia-add-phone-verify.spec.ts`
- `web-agent-testers/tests/nadia-wrong-code-retry.spec.ts`
- `web-agent-testers/tests/nadia-old-code-after-readd.spec.ts`
- `web-agent-testers/tests/nadia-sign-in.spec.ts`
- `web-agent-testers/tests/tom-phone-verify-happy.spec.ts`
- `web-agent-testers/tests/tom-phone-wrong-password.spec.ts`
- `web-agent-testers/tests/tom-phone-wrong-code-retry.spec.ts`
- `web-agent-testers/tests/tom-phone-invalid-number.spec.ts`
- `web-agent-testers/tests/tom-sign-in.spec.ts`
- `web-agent-testers/tests/arjun-phone-verify.spec.ts`
- `web-agent-testers/tests/arjun-wrong-code-rate-limit.spec.ts`
- `web-agent-testers/tests/arjun-code-screen-recovery.spec.ts`
- `web-agent-testers/tests/arjun-sign-in.spec.ts`
- `web-agent-testers/tests/paul-phone-verify-keyboard.spec.ts`
- `web-agent-testers/tests/paul-phone-verify-errors.spec.ts`
- `web-agent-testers/tests/paul-sign-in.spec.ts`

Traces are in `web-agent-testers/traces/`; full per-persona reports and screenshots are in `web-agent-testers/runs/<persona>/`.
