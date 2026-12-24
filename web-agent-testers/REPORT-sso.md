# Web-agent test report — Google SSO

Site: `http://localhost:3000` (local dev) — 2026-12-23  
Personas: **nadia** (Desktop Chrome), **tom** (iPhone SE / WebKit), **arjun** (Galaxy S24 / Chromium), **paul** (Desktop Safari / WebKit, keyboard only)

Scope: **Continue with Google** on `/login` and `/signup`, Google handoff and callback URIs, password login alongside Google, Settings → Connected accounts (disconnect/reconnect handoff), and Settings → Genres for Artist accounts. Headless personas did not sign in to Google; full OAuth sign-in/onboarding/linking was verified separately in ego-browser.

## Problems (most serious first)

### Fixed during this pass (verified by retest)
1. **Keyboard focus was lost after Disconnect in Connected accounts** — reported by **paul**. Focus now moves to the newly rendered **Connect** button. Retested: PASS.
2. **Keyboard focus was lost when adding/removing a genre or saving** — reported by **paul**. Focus now stays in the tag editor after add/remove and stays on **Save genres** after saving; the placeholder is shorter so it fits on 360 px screens. Retested: PASS.
3. **Focus was still lost when adding a genre from a “Popular on PROD4ME” suggestion** — reported by **paul** in the first retest. Activating a popular genre chip now moves focus to the “Add a tag” input. Retested: PASS.

### Remaining minor observations (no blocking SSO issue)
1. **Opening Settings leaves focus on the header gear instead of entering the panel** — **paul**, keyboard only. Pre-existing Settings behavior; next Tab reaches **Close settings**. Not specific to SSO.
2. **After disconnecting Google on a small phone, the Connect button can sit partly under the bottom nav until one scroll** — **arjun**, Galaxy S24. Reachable after scrolling; no overflow.
3. **Dev-only CSP stylesheet console messages and seed-avatar 404s on `/explore`** — **paul** and **arjun**. Pages stayed styled; unrelated to SSO.
4. **Google's own sign-in page flags small targets** (`PROD4ME`, `Forgot email?`, `Terms of Service`) — **paul**. Third-party page outside PROD4ME's control.

## What works well
- “Continue with Google” is prominent above the password form on both `/login` and `/signup`, has a clear accessible name, passes touch-target checks on phone/desktop, and correctly hands off to Google OAuth for PROD4ME (`redirect_uri` `/api/auth/callback/google`).
- Password login remains unchanged and works alongside Google for all personas.
- Settings → Connected accounts clearly shows Google as connected, disconnecting gives immediate visible feedback, and Connect correctly hands off to the link OAuth flow (`redirect_uri` `/api/account/link/google/callback`). Keyboard flow now retains focus through Disconnect and Connect.
- Artist genre editing works with mouse, touch, and keyboard, reports `Genres saved.`, and keeps focus through edits.

## Tests
All tests are plain Playwright specs in `web-agent-testers/tests/` and replay against `BASE_URL`. Known bugs recorded in each: none remaining after fixes.

- `web-agent-testers/tests/arjun-connected-accounts.spec.ts` — phone: Connected accounts disconnect feedback + Connect OAuth handoff. Guarded, no known bugs.
- `web-agent-testers/tests/arjun-login-with-google.spec.ts` — phone: Google button on `/login` hands off to Google OAuth. Guarded, no known bugs.
- `web-agent-testers/tests/arjun-signup-google.spec.ts` — phone: Google button on `/signup` above password form, handoff. Guarded, no known bugs.
- `web-agent-testers/tests/arjun-update-genres.spec.ts` — phone: edit/save genres feedback. Guarded, no known bugs.
- `web-agent-testers/tests/nadia-sso-connected-accounts.spec.ts` — desktop: connected state, disconnect, reconnect handoff. Guarded, no known bugs.
- `web-agent-testers/tests/nadia-sso-genres.spec.ts` — desktop: add/remove/save genres. Guarded, no known bugs.
- `web-agent-testers/tests/nadia-sso-login-entry.spec.ts` — desktop: `/login` Google button, keyboard focus, handoff, password form still present. Guarded, no known bugs.
- `web-agent-testers/tests/nadia-sso-signup-entry.spec.ts` — desktop: `/signup` Google button handoff. Guarded, no known bugs.
- `web-agent-testers/tests/paul-genres-editor.spec.ts` — keyboard: popular-chip add, tag input add, remove, save, focus checks. Guarded, no known bugs after retest.
- `web-agent-testers/tests/paul-google-connected-accounts.spec.ts` — keyboard: Disconnect → focus Connect → Google link handoff. Guarded, no known bugs after retest.
- `web-agent-testers/tests/paul-login-google-password.spec.ts` — keyboard: login Google button focus/handoff, then password login. Guarded, no known bugs.
- `web-agent-testers/tests/paul-signup-google.spec.ts` — keyboard: signup Google button focus/placement/handoff. Guarded, no known bugs.
- `web-agent-testers/tests/tom-connected-accounts.spec.ts` — small iPhone: Google button checks, password login, Connected accounts disconnect + Connect handoff. Guarded, no known bugs.
- `web-agent-testers/tests/tom-edit-genres.spec.ts` — small iPhone: genres add/remove/save. Guarded, no known bugs.
- `web-agent-testers/tests/tom-signup-google-handoff.spec.ts` — small iPhone: `/signup` Google handoff. Guarded, no known bugs.

Replay:

```bash
node --env-file=web-agent-testers/accounts.env ".agents/skills/web-agent-testers/scripts/wat.ts" report
```

Playwright replay requires `@playwright/test` and `BASE_URL`; test accounts are `sso_nadia`, `sso_tom`, `sso_arjun`, `sso_paul` in `web-agent-testers/accounts.json` with values in gitignored `accounts.env`.
