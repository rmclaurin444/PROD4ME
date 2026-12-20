# PROD4ME — bug fix prompts (round 3)

Source: a Briefproof check on 20 December 2026. A checker that saw only `brief.md` ran the
app from a clean copy and tried 59 lines. 47 held, 8 held in part and 4 were not met. Its
full reply is in `.briefproof/runs/20261219-2011-prod4me/7-acceptance/acceptance.md`.
The code under test is commit `94e3b41` on the `debugging` branch.

Earlier prompt files: `BUGFIX-PROMPTS-round1.md`, `BUGFIX-PROMPTS-round2.md`. Everything
not listed below already passed. Do not redo or restyle it. F9 and F10 cover two lines that
held only in part because the checker could not try them for real.

## Ground rules

- Read `AGENTS.md` first. This Next.js version differs from older ones.
- Work the prompts in order. Each names the brief lines (R numbers) it must make true.
- Change only what a prompt needs. Run `npx tsc --noEmit` after each one.
- Never commit a Stripe account id, key or password.
- Local database: Docker Postgres on port **5433**, database `prod4me`, user and password
  `postgres`. Do not run `docker compose` against it, and do not reseed it without asking.
- Line numbers are from `94e3b41` and will drift.

"prod*" below means the checker ran a production build with dummy values for three
missing settings. Development means `next dev`, which runs React Strict Mode.

---

## F1 — The Pay button can be pushed out of reach

**Lines: R14. Confidence: Verified by the checker. Fix this first: it blocks payment.**

In a 1280 × 900 window, choosing Card in Stripe's form pushed the Pay button to y = 1098,
below the window. The purchase dialog did not scroll with the wheel or with Tab, so Pay could
not be pressed. A test payment went through only in a 1400 px tall window.

The dialog is `fixed inset-0 grid place-items-center` with a card that has no height limit
and no overflow rule (`components/app/purchase-modal.tsx:243-244`). Stripe's iframe grows
when Card is chosen, so the card grows past the screen.

**Fix:** limit the card to the visible height (use `dvh` so phone browser bars count) and
let it scroll inside. Keep it centred when it fits. Make sure focus can reach Pay by Tab and
that the page behind does not scroll instead.

**Acceptance:** at 1280 × 900, 1366 × 768, 390 × 844 and 320 × 568, in light and dark mode,
a buyer can choose Card, fill in test card 4242 4242 4242 4242 and press Pay with the mouse
and with the keyboard. The dialog still closes as before.

---

## F2 — "Open this beat" links still show the wrong beat

**Lines: R22, R23, R24, R25. Confidence: symptoms verified. Both causes come from reading
the code; confirm each before fixing.**

What the checker saw:
- In development, `/?open=beat&id=<id>` ended on another beat in 7 of 7 fresh tabs, in 2 of
  2 tries with `/api/feed` delayed, and in 3 of 3 tries with a saved feed session.
  "Open in app to buy" for G3K2 led to G3K0.
- In prod* it worked with 30 beats. With 90 beats it failed in 8 of 10 tries, and
  "Open in app to buy" for G0K0 led to "Bulk 60".

**Cause 1, development only.** `components/app/app-shell.tsx` holds the link until
`feedInitialized` is true, then opens it (around line 593). React Strict Mode runs the mount
effect twice. The second `loadFeed` call returns at once because `feedLoadingRef` is still
set, and its `.finally` sets `feedInitialized` while the first load is still running. The
link opens, then the real load finishes and replaces the list.

**Cause 2, all builds.** `openBeat` looks for the beat in `GET /api/beats`, which returns
only the 50 newest beats (`getBeats()` in `lib/beats.ts`). An older beat is not found, so the
feed shows something else. `resolveBeatByTitle` has the same limit.

**Fix:**
1. Mark the feed as ready only when a real load or restore has finished, not when a
   skipped duplicate call returns.
2. Load the requested beat by its id. `getBeat(id)` already exists in `lib/beats.ts`. Add a
   `GET` handler to `app/api/beats/[id]/route.ts`, which today has only `PATCH` and
   `DELETE`. Return the same public shape as the list, without `stripeAccountId`, and 404 for
   an unknown id.
3. If the beat cannot be found, say so instead of silently showing another beat.

**Acceptance:** with more than 50 beats in the database, in both `next dev` and a production
build, the link shows exactly the requested beat: on a cold load, with `/api/feed` delayed
3 seconds, with a saved feed session in the tab, and when an older beat is requested. "Open
in app to buy" works the same way. Next and Previous work afterwards. Add cases to
`scripts/deep-link.test.ts` for the duplicate-load and older-beat cases.

---

## F3 — The signed-in feed stops at about beat 18

**Lines: R32. Confidence: Observed. Reproduce before changing anything.**

Page 2 of the feed loads, even with a 4 second delay. Then Next became disabled at "Beat 18"
for all 4 accounts tried, while beats were still unseen (11 of 29 for the artist). The
checker noted that a page shorter than 10 beats comes back with no cursor.

Where to look:
- `lib/recommendations/feed.ts`: `hasMore` decides whether a cursor is returned (lines 363
  and 487). The page itself is cut by `diversify()` and can be shorter than
  `FEED_PAGE_SIZE` (10, in `lib/recommendations/constants.ts`).
- `components/app/app-shell.tsx`: the next page is requested near the end of the list
  (around line 936), and `hasNext` is passed to the feed (around line 1323).

**Fix:** find why the cursor stops while eligible beats remain, and fix it in the feed
logic. Do not loosen the rules that hide beats on purpose, such as recently engaged ones.

**Acceptance:** a signed-in artist can press Next until every beat the feed is allowed to
show has appeared once, and Next is disabled only then. Add a test to `scripts/feed.test.ts`
for a short page that still has more beats behind it.

---

## F4 — Guests can only reach the 50 newest beats

**Lines: R34. Confidence: Verified by the checker.**

`app/explore/page.tsx:18` calls `getBeats(50)`. With 90 beats, Explore stopped at 50.

**Fix:** let guests reach every public beat, by loading more as they near the end, without
sending an unlimited list in the first page load. The counter must show the real total.

**Acceptance:** with 90 beats, a guest can go from the first to the last with Next and back
with Previous, and the counter reads 1 / 90 through 90 / 90. The first page still loads
quickly.

---

## F5 — BUY NOW can stay enabled after a producer loses payouts

**Lines: R08. Confidence: Verified by the checker.**

In a fresh tab, BUY NOW followed the payout status correctly. But after payouts were removed,
reloading the same tab still showed BUY NOW enabled. The feed is restored from
`sessionStorage` for up to 30 minutes (`components/app/app-shell.tsx`, the restore effect
around line 572), and the saved beats carry the old `producerAcceptsPayments`.

**Fix:** refresh payment status for restored beats, or check it again when the buyer opens
the purchase dialog. Keep the server check in `app/api/checkout/route.ts` as it is.

**Acceptance:** remove a producer's payouts, reload a tab with a saved session, and BUY NOW
on their beats is disabled with its note. Restoring still keeps the position in the feed.

---

## F6 — "Preview unavailable" is missing in two places

**Lines: R53. Confidence: Verified by the checker.**

When audio cannot load, the feed says "Preview unavailable" (`components/app/feed.tsx:704`).
It never appears on a beat's own page, where `app/beats/[id]/page.tsx:88` is a plain
`<audio>` element. In development it also did not appear on the first beat when `/explore`
loaded (3 of 3 tries), although prod* showed it.

**Fix:** show the same message on the beat page when its audio fails. Find out why the first
beat on `/explore` misses the error in development; Strict Mode running effects twice is a
likely cause.

**Acceptance:** with a beat whose audio file is missing, "Preview unavailable" appears on its
page, and on `/explore` when that beat is first, in development and production.

---

## F7 — No message appears under Phone

**Lines: R49. Confidence: Verified by the checker.**

Space is reserved under the Phone field, but nothing fills it: `setPhoneError` is never
called. Typing "abc" and leaving the field shows nothing. The check in `validateDetails`
(`app/(auth)/signup/page.tsx:70`) only fills the shared error at the bottom when Continue is
pressed.

**Fix:** check the phone number when the field loses focus and show the message in its
reserved space. Use the same rule as the server (`phoneError` in `lib/username.ts`, used by
`app/api/auth/register/route.ts`) so the two cannot disagree.

**Acceptance:** typing "abc" in Phone and leaving the field shows the message under it, no
field moves, and a valid number clears it. Continue still refuses an invalid number.

---

## F8 — The README is out of date

**Confidence: Verified by the checker.**

Correct these in `README.md`:
- The `.env` example uses port 5432; the Docker database is on 5433.
- `pnpm seed` does not create beats or a `producer@test.com` account. Say what it creates,
  and that beats come from `scripts/seed-recommendations.ts`.
- Document `STRIPE_SANDBOX_ACCOUNT_ID`, and which env file the seed reads it from.
- `pnpm start` exits unless `AUTH_TRUST_HOST`, `RESEND_API_KEY`,
  `STRIPE_CONNECT_WEBHOOK_SECRET` and `STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET` are set. List
  them.
- The test command needs `.env.local` as well as `.env`; `feed.test.ts` and `rec.test.ts`
  fail without it.
- Seeded beats now play and show a waveform; remove the "No audio" note.

**Acceptance:** a newcomer following only the README can set up the database, seed, run the
app, build and start it, and pass the tests.

---

## F9 — Nobody can prove a verification email is delivered

**Lines: R12. Confidence: Verified by reading the code; delivery itself was never tried.**

One click on "Resend email" returned 200 and the server logged the email with its link, but
the check ran with email sending off. The sending code itself looks right:
`sendEmail()` in `lib/email.ts` throws when the provider reports an error, and
`app/api/auth/resend-verification/route.ts` returns 500 in production when it fails. What is
missing is a way to prove delivery, and honest wording in development:

- `sendEmail()` returns only `{ sent }` and drops the provider's message id, so a send cannot
  be traced.
- Outside production the resend route always returns `devLink`, so the UI says "Link created —
  no email needed in dev" (`app/(auth)/verify-pending/page.tsx:95`,
  `components/app/app-shell.tsx:996`) even when a real email was sent.

**Fix:**
1. Return the provider's message id from `sendEmail()` along with `sent`. Keep its current
   error handling and keep addresses out of the logs.
2. Have the resend route report whether an email was actually sent. In development show the
   link and say whether an email also went out. Production wording stays "Email sent — check
   your inbox."
3. Add `scripts/check-email.ts`. It sends the real verification template through
   `sendEmail()` to a provider test address that accepts mail without reaching a person,
   then looks the message up by id until the provider reports it delivered, failing after
   about 60 seconds. Resend documents `delivered@resend.dev` for this and a way to read a sent
   message's latest event; confirm both against the installed `resend` package and Resend's
   docs before relying on them. If `RESEND_BASE_URL` points at FreeResend and it offers no
   lookup, say so and exit with a clear message instead of guessing. Never print the API key.
4. Document the script in the README next to the other checks.

**Acceptance:** with a real `RESEND_API_KEY`, `scripts/check-email.ts` exits 0 after the
provider reports the message delivered, and non-zero with a readable reason when the key or
sender is wrong. In development, the UI no longer says "no email needed" after a real email
was sent. Production behaviour is unchanged.

The owner should also confirm once by hand that the email reaches a real inbox and that its
link verifies the account.

---

## F10 — The app sends no Content Security Policy

**Lines: R59. Confidence: Verified. The line holds today only because there is no policy to
break.**

No page sends a `Content-Security-Policy` header (`next.config.mjs` sets other security
headers but not this one). The browser therefore never reports a violation, but it also never
blocks an injected script. The aim is a real policy that still produces no console errors.

Follow this Next.js version's guide, `node_modules/next/dist/docs/app/guides/content-security-policy.md`:
a fresh nonce per request, set in `proxy.ts`.

What the policy has to allow, from reading the code:
- **Scripts:** `'self'`, the nonce and `'strict-dynamic'`, plus `'unsafe-eval'` in development
  only (the guide explains why). With `'strict-dynamic'`, a host list is ignored, so Stripe.js
  (`<Script>` in `app/layout.tsx:65`) and the theme script from `next-themes`
  (`components/providers.tsx`, its `ThemeProvider` takes a `nonce` prop) must both receive the
  nonce.
- **Styles:** many components use React `style={...}` attributes, which a nonce cannot cover.
  Allow `'unsafe-inline'` for styles only. Do not allow it for scripts.
- **Stripe:** the embedded payment form loads in iframes and calls Stripe's API. Take the
  exact frame, connect and image origins from Stripe's own CSP list for Stripe.js and
  embedded Checkout; do not guess them.
- **Storage:** presigned uploads and the waveform download call the R2 endpoint; audio and
  artwork load from it and from `R2_PUBLIC_URL`. Build these origins from the same
  environment variables `lib/storage.ts` uses, not from hard-coded hosts.
- **Local files:** `blob:` for artwork previews and audio decoding (`components/app/upload.tsx`,
  `lib/upload-client.ts`), and `data:` for images and fonts if they are used.
- **Lockdown:** `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and
  `frame-ancestors 'none'` to match the existing `X-Frame-Options: DENY`.

Points to handle with care:
- `proxy.ts` is `export default NextAuth(authConfig).auth`. Add the header without changing
  who gets redirected: guests on `/` still go to `/explore`, and guests on `/studio` still go
  to `/login`.
- Nonces need dynamic rendering. Say which pages stop being static and what that costs. Do
  not switch to the experimental hash-based option instead.
- Ship it as `Content-Security-Policy-Report-Only` first. Make it enforcing only once a
  production build shows no violations. If something cannot be made clean, leave it
  report-only and list what remains.

**Acceptance:** in a production build started with the real settings (`pnpm build` then
`pnpm start`), each page sends a policy header with a different nonce on each request. With
the browser console open in Chrome, Firefox and Safari (WebKit) there are no policy
violations on `/explore`, `/login`, `/signup`, a beat page, the signed-in feed with audio
playing, the purchase dialog showing Stripe's form, artwork and audio upload, and the Studio.
The guest redirects above still work. Add a small check that fetches two pages and confirms
the header is present and its nonce changes between requests.

---

## After fixing

```bash
npx tsc --noEmit
node --env-file=.env --env-file=.env.local --test scripts/deep-link.test.ts
node --env-file=.env --env-file=.env.local --test scripts/feed.test.ts
```

After F9, with a real Resend key:

```bash
node --env-file=.env --env-file=.env.local scripts/check-email.ts
```

Then the owner types `/briefproof:recheck`. It re-tests the brief lines whose files changed,
and shows whether anything that held before has broken.
