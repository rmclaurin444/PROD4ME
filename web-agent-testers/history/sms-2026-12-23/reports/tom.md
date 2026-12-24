# tom — iPhone SE (320x568), WebKit, en-GB

Tried phone verification in Settings on the seeded profile account: add +12025550102 with password + dev code, then change to +12025550112, plus wrong-password, invalid-number, and wrong-code retry paths.

## Problems

1. **Wrong current password and invalid phone both jump to the code-entry screen with no error and no code.** On the PHONE card, submitting `Change phone number` with a wrong password returned HTTP 403 from `/api/account/phone`; submitting `12345` with the correct password returned HTTP 400. In both cases the card changed to an empty `6-digit code` field + `Verify phone` button, showed no error message and no dev code, and hid the phone/password form. The user cannot tell what went wrong and cannot retry without reloading. Expected: stay on the change form, show an error, and request no code. Page: `http://localhost:3000/` (Settings panel; API `/api/account/phone`). Screenshots: `web-agent-testers/runs/tom/244.png` (wrong password) and `web-agent-testers/runs/tom/276.png` (invalid number). Confidence: sure.

2. **A wrong 6-digit code silently destroys the code-entry screen; retry needs a whole new request.** Entering `000000` and pressing `Verify phone` returned HTTP 400 from `/api/account/phone/verify`, then replaced the code field with the `Change phone number` form. No error appeared, the password field was emptied, and the previous phone number/code context was lost. Retrying required re-entering the password, pressing `Change phone number` again to request a new code, then entering the new dev code. When the new code screen appeared, the old `000000` value was still pre-filled in the code field. Expected: show an error, keep the code field focused for retry, and clear any stale code on a fresh request. Page: `http://localhost:3000/` (Settings panel). Screenshots: `web-agent-testers/runs/tom/257.png` (after wrong code), `web-agent-testers/runs/tom/259.png` (new code request with stale `000000`). Confidence: sure.

3. **`Remove` phone button is almost unreadable in dark mode.** Measured contrast: **2.03:1** (`#6c3636` on `#0f0f0f`), 12 px bold text, needs 4.5:1. Page: `http://localhost:3000/` (Settings → PHONE). Ringed screenshot: `web-agent-testers/runs/tom/255.png`. Confidence: sure (automated contrast check).

4. **The remove-phone password placeholder is visibly clipped on 320 px screens.** In the PHONE card's second row the placeholder renders as `Current passwor` next to `Remove`, cutting off the `d` and hiding what the password is for. The input has no visible label, so the clipped placeholder is the only clue. It appears throughout the code/change states (e.g. `web-agent-testers/runs/tom/228.png`, `web-agent-testers/runs/tom/255.png`, `web-agent-testers/runs/tom/276.png`). Expected: stack the remove row on narrow screens or give it a visible label. Confidence: sure (visual). No accessibility-name failure was flagged by `wat` for this field; this is a visual/placeholder issue.

5. **The code-entry step never says which phone number is being verified.** After requesting a code for the alternate number, the card shows only `6-digit code`, the dev code, and `Verify phone`; the pending `+12025550112` disappears. This is especially confusing when switching between two saved/reserved numbers. Page: `http://localhost:3000/` (Settings → PHONE). Screenshot: `web-agent-testers/runs/tom/255.png`. Confidence: sure.

6. **Mobile keyboard/input hints could not be confirmed from the headless run.** The phone and verification fields are exposed only as generic textboxes; I saw no numeric/one-time-code inputmode or autocomplete hint in the accessibility output or screen list. Verify on a real iPhone that phone uses `inputmode="tel"`, code uses `inputmode="numeric"`/`autocomplete="one-time-code"`, and that the dev code is easy to copy or read. Confidence: needs device/DOM confirmation, not a proven failure.

## What worked well

- Happy path worked end to end: adding `+12025550102`, seeing the dev code, entering it, and then seeing both the `Phone verified.` toast and a `Verified` badge next to the number in Account. No sideways scroll, cut-off buttons, or overlapping controls appeared on the 320 px viewport.
- Changing to the alternate reserved number `+12025550112` and verifying a freshly requested code also worked once the password was re-entered.

## Account state / replay notes

- Test account now has `+12025550112` verified (changed from `+12025550102` during the retry path). The saved sign-in holds only cookies, not server-side phone state.
- `phone-verify-happy` was recorded from the initial "No phone added" state and clicks `Add phone number`; replay now sees `Change phone number`, so reset/remove the phone before replaying that test.
- The wrong-password and invalid-number tests depend on an existing verified phone so the submit button reads `Change phone number`.

## Paths saved

- `tom-sign-in` — email/password sign-in and account-nav sanity. Trace: `web-agent-testers/traces/tom-sign-in.trace.json`; test: `web-agent-testers/tests/tom-sign-in.spec.ts`. Known bugs: none in this path.
- `tom-phone-verify-happy` — add `+12025550102`, enter dev code, verify. Trace: `web-agent-testers/traces/tom-phone-verify-happy.trace.json`; test: `web-agent-testers/tests/tom-phone-verify-happy.spec.ts`. Known bugs: none; state-dependent (expects no phone on account).
- `tom-phone-wrong-password` — try changing to `+12025550112` with wrong password. Trace: `web-agent-testers/traces/tom-phone-wrong-password.trace.json`; test: `web-agent-testers/tests/tom-phone-wrong-password.spec.ts`. Known bug: code-entry screen appears after 403 with no error.
- `tom-phone-wrong-code-retry` — change to `+12025550112`, enter wrong code `000000`, re-request code, enter fresh code, verify. Trace: `web-agent-testers/traces/tom-phone-wrong-code-retry.trace.json`; test: `web-agent-testers/tests/tom-phone-wrong-code-retry.spec.ts`. Known bugs: `Remove` contrast 2.03:1; `Verify phone` disappears after wrong code; stale code pre-filled on re-request.
- `tom-phone-invalid-number` — try changing with invalid `12345` and correct password. Trace: `web-agent-testers/traces/tom-phone-invalid-number.trace.json`; test: `web-agent-testers/tests/tom-phone-invalid-number.spec.ts`. Known bug: code-entry screen appears after 400 with no error.
