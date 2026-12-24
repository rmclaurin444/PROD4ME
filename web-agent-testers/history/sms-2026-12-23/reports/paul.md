# paul — Twilio SMS / phone verification report

Persona **paul** (Desktop Safari/WebKit 26.6, en-US, dark mode, age 70, keyboard only) — signed in as `profile_paul`, opened Settings with Tab/Enter, and tested the PHONE section on the dev SMS fallback path using only the reserved numbers +12025550104 and +12025550114. Previous report backed up to `web-agent-testers/runs/paul/report-previous-google-genres.md`.

## Problems (most serious first)

### 1. Serious: Wrong current password (HTTP 403) still moves the user to the verification-code screen
- **What happened:** In Settings → PHONE, I entered reserved number `+12025550114` and a deliberately wrong password (`WrongPass123!`), then pressed Enter on `Change phone number`. The request returned `HTTP 403 http://localhost:3000/api/account/phone`, but the UI switched to the code screen: `Phone verification code` textbox and `Verify phone` button were shown. No `Dev mode — verification code` text was generated, no readable error message was visible, and focus went `LOST`.
- **What I expected:** Stay on the phone-number form, show a clear wrong-password error, keep the user's entries, and keep focus on the password field or the submit button.
- **Page:** `http://localhost:3000/` (Settings panel, PHONE section; Settings does not change the URL)
- **Screenshot:** `web-agent-testers/runs/paul/1347.png` (state also `1348.png`)
- **Certainty:** Sure of the 403, the move to the code screen, the missing dev code, and lost focus.

### 2. Serious: Wrong verification code (HTTP 400) kicks the user out of the code screen with focus lost
- **What happened:** With a fresh valid dev code shown (`Dev mode — verification code: 753194`), I entered wrong code `000000`, Tab to `Verify phone`, and pressed Enter. The request returned `HTTP 400 http://localhost:3000/api/account/phone/verify`; the UI returned to the phone-number form (`Phone number` value `+12025550114`, `Change phone number`, Remove-password row) and focus went `LOST`. A message band is present under the phone input in the screenshot, but `wat` masks its text because it contains the phone number, so I could not read the wording. The next Tab from the lost focus skipped the phone fields and landed on `Current password to remove phone` (`1384.png`).
- **What I expected:** Stay on the verification-code screen so the user can correct the code; show a readable error, keep the code field available, and keep or place focus in the code field (or error). A wrong code should not discard the flow.
- **Page:** `http://localhost:3000/` (Settings panel, PHONE section)
- **Screenshot:** `web-agent-testers/runs/paul/1383.png` (next Tab: `1384.png`; before submitting wrong code: `1382.png`)
- **Certainty:** Sure of the 400, the kickout to the phone form, and lost focus. The error wording itself is masked by the test harness and was not read.

### 3. Medium: Focus is LOST when the code screen appears, and the next Tab skips the code field
- **What happened:** Pressing Enter on `Add phone number` (first path) or `Change phone number` (second path, correct password) returned `focus: LOST: no element of the page has it`. The very next Tab did not land in `Phone verification code`; it landed on `Current password to remove phone`, which sits after the code controls in DOM order. I had to press Shift+Tab to reach the code field.
- **What I expected:** Focus moves into the verification-code field (or at least the next Tab lands on it), so a keyboard-only user can type the code without hunting backwards.
- **Page:** `http://localhost:3000/` (Settings panel, PHONE section)
- **Screenshots:** first add: `web-agent-testers/runs/paul/1297.png` (lost), `1298.png` (next Tab lands on remove-phone password); change flow: `1376.png` (lost), `1379.png` (next Tab lands on remove-phone password)
- **Certainty:** Sure.

### 4. Medium: Focus is LOST again after successful verification
- **What happened:** After entering the correct dev code and pressing Enter on `Verify phone`, Settings returned to the phone-number summary/form with `Change phone number` visible and `Phone verified.` shown at the top, but the focus line reported `LOST`. This happened in both the first-add and the change-phone flows.
- **What I expected:** Focus moves to a meaningful next control (for example the phone-number field, `Change phone number`, or the status message), not nowhere.
- **Page:** `http://localhost:3000/` (Settings panel, PHONE section)
- **Screenshots:** `web-agent-testers/runs/paul/1303.png` (first add), `1396.png` (change to alternate number)
- **Certainty:** Sure.

### 5. Minor: Retry prefilled the stale wrong code
- **What happened:** After wrong-code kickout, I Shift+Tabbed back, re-entered the correct password and requested a fresh code. The new code screen showed the new dev code `142878`, but the code field still contained the stale wrong value `000000`.
- **What I expected:** A fresh code request starts with an empty code field, or selects the old value so typing replaces it.
- **Page:** `http://localhost:3000/` (Settings panel, PHONE section)
- **Screenshot:** `web-agent-testers/runs/paul/1391.png`
- **Certainty:** Sure of the value; whether it is intended is uncertain, but it adds confusion on retry.

## Dark-mode contrast and accessibility measurements

No contrast or target-size failures were measured in the Phone section.

- `Phone verified.` success banner: **10.58:1** (`#4ade80` on `#08170d`), 12 px bold — passes 4.5:1. Screenshot `web-agent-testers/runs/paul/1310.png`.
- `ACCOUNT` heading: **7.59:1** (`#a3a3a3` on `#0f0f0f`), 14 px bold — passes.
- `Verified` badge: **8.33:1** (`#4ade80` on `#182e20`), 10 px bold — contrast passes, but 10 px is very small for this 70-year-old persona.
- Phone number `+12025550104`: **19.16:1** (`#ffffff` on `#0f0f0f`), 14 px — passes. Screenshot `web-agent-testers/runs/paul/1311.png`.
- `Settings` heading: **21.00:1** (`#ffffff` on `#000000`), 36 px bold — passes.
- `PHONE` section heading: **7.59:1** (`#a3a3a3` on `#0f0f0f`), 14 px bold — passes.
- `Dev mode — verification code: 753194`: **7.59:1** (`#a3a3a3` on `#0f0f0f`), **11 px** regular — contrast passes 4.5:1, but 11 px is small and low-prominence for an older user who must read the code. Screenshot `web-agent-testers/runs/paul/1376.png`.
- Error messages in the phone card could not be read or contrast-measured because `wat` masks their text in screenshots and the list (they contain the phone number).

Other accessibility notes:
- The screen list flagged **no unlabeled controls** and **no targets under 24x24** in the PHONE section. Password fields have accessible names (`Current password for phone change`, `Current password to remove phone`); buttons and tabs are large.
- Focus rings on the phone fields and buttons were clearly `shown` (for example `Phone number` 12.5:1 ring, `Add phone number` 12.5:1, `Verify phone` 12.5:1), except for the LOST states reported above.
- Console noise in `SINCE THE LAST SCREEN`: repeated CSP stylesheet errors (`Refused to apply a stylesheet because its hash, its nonce, or 'unsafe-inline' ...`) on Settings and the start page. Pages still looked styled; likely dev/test noise. The relevant API failures were the real `HTTP 403 /api/account/phone` and `HTTP 400 /api/account/phone/verify` responses above.

## What worked well

- Keyboard-only sign-in as `profile_paul`, Tab/Shift+Tab movement, Enter activation, and visible focus on the login and Settings controls all worked.
- With the correct password, the dev SMS fallback reliably showed a 6-digit dev code in Settings; entering the correct code with Enter verified both +12025550104 and, after retry, +12025550114. The account summary updated to the phone number with a `Verified` badge and `Phone verified.` status.
- After recovering with Shift+Tab, the retry flow (correct password → fresh dev code → correct code) did succeed, so the failures are in error handling and focus management rather than the happy-path API.

## Paths saved

- **`sign-in`** (`tests/paul-sign-in.spec.ts`, trace in `traces/paul-sign-in.trace.json`) — signed in with `profile_paul` from `/explore` via keyboard. **Known bugs:** none.
- **`phone-verify-keyboard`** (`tests/paul-phone-verify-keyboard.spec.ts`, `traces/paul-phone-verify-keyboard.trace.json`) — signed-in Settings → PHONE; entered reserved number `+12025550104` and correct password, pressed Enter on `Add phone number`; reached code screen, used Shift+Tab to reach code field, entered dev code, pressed Enter on `Verify phone`; expected `Change phone number` and `Phone verified.`. **Known bugs:** `s62-focused-1` — focus is LOST after successful verification instead of returning to the phone field.
- **`phone-verify-errors`** (`tests/paul-phone-verify-errors.spec.ts`, `traces/paul-phone-verify-errors.trace.json`) — signed-in Settings → PHONE with existing verified number; entered alternate `+12025550114` with wrong password → wrongly moved to code screen on 403 (Supposed-to-be-hidden code field bug `s43-notVisible-1`; lost-focus bug `s43-focused-2`); reloaded, retried with correct password → code screen focus lost and next Tab skips code (`s72-focused-1`); entered wrong code `000000` → kicked back to phone form, dev-code message gone (`s76-visible-1`), focus lost (`s76-focused-2`); next Tab skips fields (`s77-focused-1`); recovered with Shift+Tab, requested fresh dev code, verified `+12025550114` → `Phone verified.`. **Known bugs:** wrong-password 403 moves to code screen; wrong-code 400 kicks out of code screen; focus LOST after code-screen transitions, after kickout, and after success.
