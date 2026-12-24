# nadia — Twilio SMS / phone verification in Settings

Persona: nadia (Desktop Chrome, 1280x720, en-GB). Signed in as the test account, opened Settings, and tested adding +12025550101, changing to +12025550111, submitting a wrong code, retrying, and removing/re-adding the same number to test whether an old code still works. This local environment used the dev-code fallback shown in the PHONE section.

## Problems

1. **A wrong code destroys the retry path: there is no code field or retry button afterwards.**
   - What happened: At the PHONE code screen I submitted code `000000`. The server returned `HTTP 400 /api/account/phone/verify`, and the PHONE section immediately changed from the code form to a verified-looking layout (`+12025550111` field, `Change phone number`, `Remove`) with no code input and no error inline. The recorded bug is `bug visible "Verify phone"` in `wrong-code-retry`.
   - What I expected: an inline "Incorrect code" message and the existing code field/Verify phone button left in place so I could retype the correct code, or an explicit fresh-code/resend action.
   - Actual retry: I could not retry the original code. Clicking `Change phone number` again with the same number and password requested a new code; only that new code worked. The old code was therefore not usable after the failed attempt, but the UI gave no explanation of that.
   - Page: `http://localhost:3000/` → Settings (overlay on the home page) → PHONE.
   - Screenshots: `web-agent-testers/runs/nadia/432.png` (PHONE section after the wrong code: looks like the verified/change layout, no error), `web-agent-testers/runs/nadia/436.png` (top of the page: "Incorrect code", `+12025550111`, "Unverified").
   - Confidence: sure — reproduced with a wrong 6-digit code and the resulting 400 response.

2. **The error feedback is off-screen and the unverified state looks like the verified state.**
   - What happened: While positioned at the PHONE section 1,296 px down the Settings page, the error toast "Incorrect code" appeared at the very top of the page; it was not visible at the form. The PHONE section showed the `Change phone number` / `Remove` layout identical to a verified number. Only scrolling to the top showed the account row `+12025550111 Unverified`.
   - What I expected: the error beside the code field, and a clear unverified/pending state at the PHONE section rather than a layout that looks successfully changed.
   - Page: `http://localhost:3000/` → Settings → PHONE.
   - Screenshots: `web-agent-testers/runs/nadia/432.png` (what the user sees at the form after the error), `web-agent-testers/runs/nadia/436.png` (top toast and "Unverified" row). Same pattern after the old-code attempt: `web-agent-testers/runs/nadia/461.png` vs `web-agent-testers/runs/nadia/465.png`.
   - Confidence: sure.

3. **Code screen has no resend, back/cancel, or destination-number reminder.**
   - What happened: After clicking `Add phone number` or `Change phone number`, the PHONE section showed only the code field, `Dev mode — verification code: …`, `Verify phone`, a password field for removal, and `Remove`. There was no "Resend code", "Back"/"Cancel"/"Change number", and the entered phone number was no longer shown anywhere in the PHONE section.
   - What I expected: a resend/change-number/cancel path and a line stating which number the code was sent to.
   - Page: `http://localhost:3000/` → Settings → PHONE.
   - Screenshots: `web-agent-testers/runs/nadia/415.png`, `web-agent-testers/runs/nadia/430.png`, `web-agent-testers/runs/nadia/459.png`.
   - Confidence: sure for the code screen as rendered; the only exit I found was `Remove` with a password or leaving Settings.

4. **Minor: success confirmation exists only at the top of Settings.**
   - What happened: After a correct code, the PHONE section itself showed no "Verified" badge or success text — just the number field and Change/Remove buttons, the same layout as the unverified state. The success toast "Phone verified." and the `Verified` label were only visible at the top of the Settings page.
   - Page: `http://localhost:3000/` → Settings → PHONE.
   - Screenshots: `web-agent-testers/runs/nadia/417.png` (PHONE section after success, no success indicator), `web-agent-testers/runs/nadia/421.png` (top shows "Phone verified." and "Verified +12025550101").
   - Confidence: sure.

## Lifecycle / edge result

- Removing the verified alternate number with the current password worked; the PHONE section returned to `Phone number` + `Add phone number`.
- Re-adding the same number (+12025550111) and requesting a new code, then submitting the code from the previous verification request, was **rejected**: `HTTP 400 /api/account/phone/verify`, top toast "Incorrect code", account row `+12025550111 Unverified`. No stale-code security bug found.
- The rejection reopened the same broken retry/error-display state described in problems 1–2.
- Cleanup: I restored +12025550101 as the verified phone number at the end of testing.

## What worked well

- The dev-code fallback is clear on the initial code screen and the correct code verifies cleanly; the top account row then shows the number with `Verified`.
- Password confirmation is required for both adding/changing and removing a phone number, and the old code was correctly invalidated after remove/re-add.

## Paths saved

- `sign-in`: password sign-in with the saved test account; expects "Sign out". Known bugs: none. Trace: `web-agent-testers/traces/nadia-sign-in.trace.json`; test: `web-agent-testers/tests/nadia-sign-in.spec.ts`.
- `add-phone-verify`: signed in → Settings → scroll to PHONE → add +12025550101 with password → dev code shown → enter it → Verify phone → expects `+12025550101` and "Phone verified.". Known bugs: no resend/cancel on code screen; success feedback only at top of Settings. Trace: `web-agent-testers/traces/nadia-add-phone-verify.trace.json`; test: `web-agent-testers/tests/nadia-add-phone-verify.spec.ts`.
- `wrong-code-retry`: signed in → Settings → PHONE → change to +12025550111 with password → request code → submit wrong code → records missing "Verify phone" retry control → re-request code → enter fresh correct code → verify. Known bugs: retry field/button disappears after a wrong code; error toast is at the top off-screen; unverified state looks like the verified layout. Trace: `web-agent-testers/traces/nadia-wrong-code-retry.trace.json`; test: `web-agent-testers/tests/nadia-wrong-code-retry.spec.ts`.
- `old-code-after-readd`: signed in → Settings → PHONE → remove verified +12025550111 with password → re-add same number → request new code → submit old code → expects "Incorrect code" and "Unverified" (old code correctly rejected). Known bugs: same confusing error/retry state. Trace: `web-agent-testers/traces/nadia-old-code-after-readd.trace.json`; test: `web-agent-testers/tests/nadia-old-code-after-readd.spec.ts`.
