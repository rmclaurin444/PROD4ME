# Change run report: prod4me, 2026-12-20

Change request: "fix R12 email send, R24/R25 dev deep link, R32 feed paging, R53 beat-page preview message"

All 4 items pass the blind check. Regression: 55 of 59 base requirements still hold, 0 broken. The other 4 were only partly re-checked (see below).

## What changed and why

- **R12, email send** (`1bdc976`). The real send failed because the owner's Resend API keys were sending-only and scoped to a domain. The owner created a new full-access key. The code now falls back once to `onboarding@resend.dev` outside production when Resend refuses the sender (it never does so in production or with FreeResend). Its error names the key-scope problem plainly. `scripts/check-email.ts` reports the sender and whether the fallback ran. Two `email-provider` tests were wrong, not the code, and were fixed.
- **R24/R25, dev deep link** (`710a10c`). In dev, React Strict Mode runs mount effects twice. On the first run, the session-save effect wrote an empty feed over the saved session. Restore then found nothing and reloaded the feed over the deep-linked beat. Now restore runs once per mount, saving waits for the first load, and the tag effect loads only on a real tag change. Opening a beat from a saved tag feed no longer reloads over it.
- **R32, feed paging** (`256ee42`). Once a user had seen every beat (the 7-day seen rule), the feed returned an empty page before its fallback tier could run. Now the fallback runs and pages with a cursor, with no repeats. It never includes the user's own beats or sold exclusives. A strict chain that runs out continues into fallback pages. Test 12 no longer depends on other beats in the database.
- **R53, beat-page preview message** (`bfc26b7`). The `<audio>` could fail before React hydrated, so the error event was missed. The component now checks the element's error state after mount.

## Requirements

| ID | Quote | Status | Evidence |
|---|---|---|---|
| R01 | fix R12 email send | done | One click on "Resend email": 200, emailSent:true. Resend's record: to delivered@resend.dev from `PROD4ME <noreply@prod4me.com>`, last_event=delivered |
| R02 | R24/R25 dev deep link | done | In a browsed tab with a saved session, `/?open=beat&id=` and "Open in app to buy" showed the exact beat, in dev (Strict Mode) and in prod |
| R03 | R32 feed paging | done | Dev and prod: cursor pages loaded; Next walked 29 distinct beats, then disabled at the feed's end |
| R04 | R53 beat-page preview message | done | Missing audio: the beat page shows "Preview unavailable" in dev and prod, as guest and as artist |

## Regression

55 of 59 base requirements hold. None broke. These 4 were only partly re-checked, in the checker's words:
- **R15/R16 (contrast in the Stripe form):** "the Stripe form loaded with Contact information, Email, Payment method and Total due, but I did not re-measure contrast." purchase-modal.tsx was untouched by this change.
- **R47 ("Create account" creates the account):** "I did not press the producer's button (also unpressed in the base run)."
- **R51 (seeded beat plays):** "audio loads (readyState 4, no error), but headless playback was not seen (same as the base run)."

## Running and testing notes (from the checker)

- There is no `pnpm test` script; the README lists only 3 of the 12 `scripts/*.test.ts` suites.
- Next.js replaces an empty shell variable with the `.env.local` value, so `RESEND_API_KEY=` in the shell does not turn email off for `pnpm dev` / `pnpm start`. The README doesn't warn about this.
- `pnpm start` with `RESEND_BASE_URL` set accepts only FreeResend `frs_…` keys. This is not documented.
- Re-running `scripts/seed-recommendations.ts` after changing a seeded user's email fails on a unique username, and re-seeding changes every beat id. Neither is documented.

## Later (from reviews, not fixed)

- T04: `NETWORK_NO_SOURCE` can be momentary when a new `src` starts to load, so a click-driven source change might briefly show a false "Preview unavailable".
- T01: sender rejection matches the message text only; `statusCode` is unused.
- T03: the fallback reads the whole pool on every page; the chain stops after 300 delivered ids.
- T02: a deep link from a restored tag feed keeps that feed's beats, untagged, until a refresh.
- `feed.test.ts` fixture usernames break later runs after a failed cleanup (this predates the change).

## Owner actions

- Delete the old sending-only Resend keys ("dammy", "PROD4ME") if nothing else uses them.
- Optional: delete the Playwright Chromium folders in `%LOCALAPPDATA%\ms-playwright` (`chromium-1260`, `chromium_headless_shell-1260`).

## Usage by stage

| Stage | Tokens | Requests |
|---|---|---|
| Preflight | 763k | 6 |
| Briefing | 1.48M | 11 |
| Spec | 892k | 7 |
| Plan | 672k | 4 |
| Build | 32.94M | 330 |
| Acceptance | 10.65M | 99 |
| **Total** | **47.39M** | |

Time: Build 50m · Acceptance 3h 25m (including the pause).
