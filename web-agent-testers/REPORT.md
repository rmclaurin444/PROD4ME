# PROD4ME web-agent test report — support console + support access

Site: `http://localhost:3000` · Date: 2026-12-26
Personas: **nadia** (Desktop Chrome, admin), **tom** (iPhone SE, WebKit, artist), **arjun** (Galaxy S24, Chromium, support staff).

## Problems found + fixes

1. **Terms page platform fee was missing its percent sign — nadia.**
   - Section 5 said `platform fee of 12` instead of `12%`.
   - Fix: render `${feePercent}%` in `app/terms/page.tsx`.

2. **User 360 Close button was a 32.7 × 16 px touch target — nadia, arjun.**
   - Fix: enlarged to a minimum 24 × 24 px target with padding.

3. **Analytics "Include dev data" checkbox was 13 × 13 px — nadia.**
   - Fix: checkbox is now 24 × 24 px with a 24 px-high label.

4. **Support topic select was 230 × 21 px on iPhone SE — tom.**
   - Fix: minimum height 44 px to match the other form fields.

5. **Support footer links were 16 px high on iPhone SE — tom.**
   - Fix: footer links now use a 36 px-high inline touch target. Same fix applied to legal page footer.

6. **Terms table-of-contents links were 16 px high — nadia.**
   - Fix: TOC links now use a 24 px-high inline target.

7. **Auth support links were below the fold on login/signup — tom.**
   - Fix: moved "Need help? Contact support" to the top bar next to the theme toggle, visible without scrolling.

8. **Signed-out `/verify-pending` showed "Sign out" and polled 401 — tom.**
   - Fix: shows a loading state while session resolves; signed-out visitors now see "Sign in to verify your email" with Log in and Contact support links. Polling only runs for authenticated sessions.

9. **Signed-out Explore header had no support link — tom.**
   - Fix: added a "Get support" lifebuoy link to the guest Explore header; theme toggle moves to 380 px+ widths to keep the 320 px header within width.

10. **Admin placeholders clipped on 360 px phones — arjun.**
    - Fix: shortened the user search and evidence-note placeholders.

11. **Support page mentioned Terms of Service as plain text — nadia.**
    - Fix: made it a link to `/terms`. Also updated the support policy copy to explicitly state no refunds except where required by law, and updated Terms/Privacy wording.

Note: Arjun could not observe unverified → verified with seed data because all seeded users were verified. Verified separately via API test: setting a user unverified then running `verify-email` with evidence marked the user verified and wrote the audit row.

## What worked well

- Admin console global search, User 360, Support inbox triage, and "Open user" worked on desktop and mobile.
- Guardrails held: Verify email disabled without evidence, Remove disabled without reason, internal notes and beat remove/restore wrote audit, analytics read-only with no Refund control, support staff had no admin controls and admin routes 404'd.
- Mobile support entry points worked signed in: header icon, Settings shortcut, topic/email prefill, form submission success, sales-final policy copy.
- No horizontal overflow or cut-off critical controls on Support or `/admin` mobile layouts. No unnamed controls or placeholder-only labels.

## Tests

- `web-agent-testers/tests/nadia-sign-in.spec.ts` — admin sign-in.
- `web-agent-testers/tests/nadia-admin-user-360.spec.ts` — search, User 360, verify-email evidence guardrail, internal note.
- `web-agent-testers/tests/nadia-support-inbox.spec.ts` — support inbox listing and open-user deep link.
- `web-agent-testers/tests/nadia-moderate-beat.spec.ts` — remove/restore beat with reason.
- `web-agent-testers/tests/nadia-analytics-settings.spec.ts` — read-only analytics, no Refund, platform settings.
- `web-agent-testers/tests/nadia-policy-wording.spec.ts` — support/terms sales-final wording and fee percentage.
- `web-agent-testers/tests/tom-sign-in.spec.ts` — normal artist sign-in.
- `web-agent-testers/tests/tom-support-form-header.spec.ts` — mobile header support icon and form submission.
- `web-agent-testers/tests/tom-settings-support-shortcut.spec.ts` — mobile Settings support shortcut.
- `web-agent-testers/tests/tom-support-topic-prefill.spec.ts` — topic query prefill, mobile layout, policy copy.
- `web-agent-testers/tests/tom-auth-support-links.spec.ts` — login/signup/forgot/verify-pending support links.
- `web-agent-testers/tests/arjun-sign-in.spec.ts` — support staff sign-in.
- `web-agent-testers/tests/arjun-triage-inbox-user360.spec.ts` — triage and User 360 context.
- `web-agent-testers/tests/arjun-support-user360-no-admin-controls.spec.ts` — admin controls absent for support staff.
- `web-agent-testers/tests/arjun-verify-email-and-admin-boundaries.spec.ts` — verification evidence and 404 admin boundaries.
