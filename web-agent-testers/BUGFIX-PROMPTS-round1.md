# PROD4ME — bug fix prompts

Source: four AI persona testers (Desktop Chrome, Desktop Firefox, iPhone SE, Galaxy S24)
drove `http://localhost:3000` on 19 December 2026, plus a manual signed-in purchase run and
code verification of every claim. Generated from `web-agent-testers/REPORT.md`.

## How to use this file

Each item below is a self-contained prompt. Work them one at a time, in order. Each gives
the symptom, the evidence, the file to start in, and a concrete acceptance check.

Confidence labels:
- **Verified** — confirmed in the source or the database, not just observed.
- **Observed** — a tester saw it; the cause is not yet pinned down. Reproduce first.

Environment note: the local database is Postgres in Docker on **port 5433** (not 5432),
user `postgres`, password `postgres`, database `prod4me`.

**The purchase path has been proven to work end to end.** After clearing the gates in P7,
P17 and P18, a signed-in artist completed a real Stripe sandbox purchase: checkout session
`complete` / `paid`, `pi_3UoWTlDHQ9ERcnuW1B1IMcXd` **succeeded**, $19.00 with a 228-cent
application fee transferred to the producer's connected account, a `SUCCEEDED` Payment row,
a `NON_EXCLUSIVE` License row, and the `/checkout/success` screen. So none of the items
below are "payments are broken" — the server, Stripe and the licence grant are sound. They
are gates and form defects standing in a real buyer's way.

---

## P1 — Guests are bounced to the login wall instead of the public feed

**Confidence: Verified.**

`GET /` returns `307 → /login?callbackUrl=...` for a signed-out visitor. The first screen a
new visitor sees is "Welcome back / Log in", which never says what PROD4ME is or sells. One
tester could not work out what the site offered in two minutes.

This contradicts the app's own intent. `app/page.tsx` lines 14-16 read:

```ts
// guests land on the public explore feed (read-only, sign-up prompts)
if (!session?.user?.id) {
  redirect('/explore')
}
```

That code never runs. `proxy.ts` (Next 16's renamed middleware) wraps the NextAuth
`authorized` callback in `lib/auth.config.ts:58`, which bounces the request first.
`PUBLIC_PATHS` at `lib/auth.config.ts:8` lists `/terms`, `/privacy`, `/explore` and a few
others, but **not** `/`.

**Fix:** allow `/` through the `authorized` callback so the page component can run its own
guest redirect. Take care that `PUBLIC_PATHS` matching is exact-or-prefix: a bare `'/'`
entry would make every path public, because of the `path.endsWith('/') && pathname.startsWith(path)`
branch on line 66. Match `/` exactly instead.

**Acceptance:** `curl -s -o /dev/null -D - http://localhost:3000/` as a guest returns a
redirect to `/explore`, not `/login`. A signed-in user still gets the app shell at `/`. A
guest hitting `/studio` is still sent to `/login`.

---

## P2 — The feed gives no discoverable way to reach the next beat

**Confidence: Verified.**

Three testers on three browsers each concluded the catalogue was one beat deep. All of them
saw only "Rec Beat G5K4", clicked its title, price and tags, got nothing, and gave up.

The data is fine: `/explore` loads all 30 beats and ships them to the browser.
`components/app/guest-explore.tsx:39` holds an `index` in state and renders one beat at a
time; `onNext` is wired at line 112 and reaches `goNext` in `components/app/feed.tsx:235`.
So one-beat-at-a-time is by design — but no tester could find the control that advances it.

**Fix:** give the feed a visible, keyboard-reachable next/previous affordance. Three
independent testers failing to find it is the finding; the swipe or scroll gesture alone is
not discoverable on desktop.

**Acceptance:** from a cold load of `/explore` with no instructions, a visible control
advances to beat 2 and back to beat 1, reachable by Tab and operable by Enter or Space.

---

## P3 — There is no beat detail page

**Confidence: Verified.**

A careful-buyer persona could not compare licence tiers or read any terms. The only price
signal anywhere is the string "from $19" on the card. Clicking the title does nothing.

`app/` contains `api/beats` and `api/comments/[beatId]` but **no** beat page route. There is
nowhere for "open the beat and read the licence" to go.

**Fix:** add a beat detail route showing licence tiers, what each grants, the price of each,
and the producer. Link the card title and price to it.

**Acceptance:** clicking a beat title opens a page at a stable URL that lists every licence
tier with its price and terms, and that URL can be shared and reloaded.

---

## P4 — Producer and logo links send guests to login with a callback that loses the destination

**Confidence: Observed, seen twice.**

Clicking the producer name `rec_producer_1` on `/explore` goes to
`/login?callbackUrl=%2Fexplore`. Clicking the PROD4ME logo in the header does the same.
Neither is a producer profile, and the callback returns to the feed rather than to the thing
that was clicked.

**Fix:** a producer name should open that producer's public profile. If a profile genuinely
requires sign-in, the `callbackUrl` must carry the producer's URL, not `/explore`.

**Acceptance:** as a guest, clicking a producer name either opens their public profile, or
goes to `/login` with a `callbackUrl` pointing at that producer's page; after signing in you
land there, not on the feed.

---

## P5 — Beat audio 404s, so nothing can be previewed

**Confidence: Verified (reproduced by three testers).**

Every tester who reached the feed saw the same failure: the audio fixture
`prod4me-private/rec/fixture.mp3` on the R2 bucket returns HTTP 404 on every load. The
player shows `0:00 / 0:00` or "No audio" and logs a console error. A buyer cannot listen
before buying — on a beat marketplace that is the core interaction.

This is almost certainly missing seed media rather than player code.

**Fix:** either upload a real fixture audio file for seeded beats, or have the seed point at
an asset that exists. Separately, the player should show an explicit "preview unavailable"
state rather than a dead 0:00 scrubber.

**Acceptance:** a seeded beat plays audio in the feed. If an audio file is genuinely
missing, the card says so in words instead of showing a scrubber that cannot move.

---

## P6 — Stripe's embedded payment form renders light-on-dark and is unreadable

**Confidence: Verified in code and in a screenshot.**

The purchase sheet is dark. Stripe's embedded form inside it renders with a light theme, so
"Contact information", "Email", "Payment method" and "Total due" come out dark grey on near
black. Screenshot: `runs/` plus the manual run.

Cause is hardcoded in `components/app/purchase-modal.tsx:49`:

```ts
const APPEARANCE = {
  theme: 'stripe',
  variables: {
    colorBackground: '#ffffff',
    colorText: '#30313d',
    ...
  },
}
```

`APPEARANCE` is a module-level constant, so it cannot follow the app's light/dark mode.

**Fix:** derive the Stripe appearance from the active colour mode. Use `theme: 'night'` or a
dark variable set when the app is in dark mode, and keep the light values for light mode.
Make sure it is computed per render, not frozen at module scope.

**Acceptance:** in dark mode every label in the Stripe form meets 4.5:1 against its
background; in light mode the form still looks correct. Check "Contact information", "Email",
"Payment method" and "Total due" specifically.

---

## P7 — The verification gate fires at the very end of the purchase flow

**Confidence: Verified.**

An unverified user sees `BUY NOW` fully enabled, opens the purchase sheet, picks a licence,
taps "Pay with card" — and only then gets HTTP 403 "Verify your email to purchase" from
`/api/checkout`. The whole flow is walked before the blocker appears.

The server-side gate is correct and should stay. The problem is that nothing earlier in the
UI reflects it.

**Fix:** surface the verification requirement at the point where the user first commits —
on `BUY NOW` itself, or at the top of the purchase sheet — with a direct link to resend
verification.

**Acceptance:** an unverified signed-in user can tell, before filling in any payment detail,
that they must verify their email, and can reach the resend action in one click.

---

## P8 — /verify-pending tells users everything else works, which is untrue

**Confidence: Observed.**

`app/(auth)/verify-pending/page.tsx` contains copy saying "everything else works without
it". Purchasing does not work without it (see P7). The flow also offers "Continue browsing
without verifying", which reinforces the impression.

**Fix:** correct the copy to name what verification actually gates — purchases, and the
Studio.

**Acceptance:** the page states that buying requires a verified email.

---

## P9 — Disabled BUY NOW is unreadable and does not explain itself

**Confidence: Verified, with a correction.**

When a producer cannot accept payments, `BUY NOW` renders at contrast **1.88:1**
(`#3d3d3d` on `#666666`), far under the 4.5:1 minimum, and a click simply times out. The
only explanation is 10px text underneath: "This producer isn't accepting payments yet."
(`components/app/purchase-modal.tsx:69`, `NOT_ACCEPTING_PAYMENTS_NOTE`).

**Correction to an earlier report:** the 1.88:1 figure is the *disabled* state only. In its
enabled state the same button measures 21:1 and passes. Do not "fix" the enabled button.

**Fix:** give the disabled state a legible, intentional disabled treatment that still meets
contrast guidance for disabled controls, and raise the explanatory note above 10px so the
reason is readable at a glance.

**Acceptance:** the disabled BUY NOW is visibly disabled, its explanatory note is at least
the body text size, and the enabled state is unchanged.

---

## P10 — Signup step counter contradicts itself

**Confidence: Observed.**

In `app/(auth)/signup/page.tsx` the counter reads "Step 1 of 2", then "Step 2 of 2", then
"Step 3 of 3". The total changes mid-flow.

**Fix:** compute the total from the actual number of steps, and keep it constant for a given
path through the form.

**Acceptance:** walking the whole signup flow, the denominator never changes and the final
step's number equals it.

---

## P11 — The signup form shifts under the user while typing

**Confidence: Observed, seen twice.**

An optional Phone field appears once the username is entered, and validation messages push
the form down. One tester's email ended up in the Phone field because the layout moved
mid-typing. The Continue button also moves out of view.

**Fix:** reserve space for conditional fields and validation messages so their appearance
does not reflow the fields above them.

**Acceptance:** typing through the whole form, no field already on screen changes its
vertical position.

---

## P12 — The fixed test-mode banner covers content on small screens

**Confidence: Observed, seen twice.**

`components/app/test-mode-banner.tsx` is fixed to the bottom of the viewport. On a 320x568
screen it hides the Phone and Email fields and the Continue button until the user scrolls.
On the Android feed, the bottom nav's "Discover" label overlaps its logo button and the
"Following / For You" tabs overlap the search box and the settings button.

**Fix:** have the banner occupy layout space, or add equivalent bottom padding to the
scrollable regions it overlays, so nothing is permanently hidden behind it.

**Acceptance:** at 320x568, every signup field and the Continue button are reachable without
the banner covering them, and no feed control overlaps another.

---

## P13 — Tap targets below the 24px minimum

**Confidence: Verified, measured.**

| Control | Measured | Page |
|---|---|---|
| Forgot password? | 122 x 16 | /login |
| Back | 59.5 x 20 | /signup step 2 |
| Sign out | 48 x 16 | feed |
| Wrong email? | 270 x 16 | /verify-pending |
| Search people | 98 x 20 | feed |
| Tag input | ~20 high | upload |
| Remove tag | 12 x 12 | upload |

**Fix:** raise each to at least 24x24 CSS px of hit area, with padding rather than font size
where the visual design should not change.

**Acceptance:** each control above measures at least 24px in both dimensions.

---

## P14 — Made-up test emails are rejected while the placeholder suggests one

**Confidence: Verified.**

`@example.com` addresses are rejected with "That email domain can't receive mail. Check for
typos." The check lives in `lib/email-check.ts`, called from
`app/api/auth/register/route.ts`. The behaviour is correct for real signups, but the form's
own placeholder reads `you@example.com`, which the validator will always reject. It also
blocks automated testing.

**Fix:** change the placeholder so it does not suggest a domain the validator rejects.
Consider allowing reserved test domains when not in production.

**Acceptance:** the placeholder domain is not one the validator rejects.

---

## P15 — Contradictory pricing message

**Confidence: Observed.**

The test-mode banner says "make your beats free for now, we are still in test mode" while
beat cards say "from $19". A buyer cannot tell whether anything costs money.

**Fix:** make the banner's audience explicit (it addresses producers, not buyers), or drop
the free claim while prices are shown.

**Acceptance:** no screen shows a free claim and a price for the same thing at the same time.

---

## P16 — The header scrolls away on desktop

**Confidence: Observed.**

After about 102px of scrolling on `/explore`, the header — Log in, Sign up and the nav — is
gone from the page. A guest who scrolls has no visible way to sign up.

**Fix:** keep the primary navigation and the sign-up action reachable while scrolling.

**Acceptance:** Log in and Sign up remain reachable at any scroll position on `/explore`.

---

## P17 — Buying is gated on role, and nothing says so

**Confidence: Verified.**

`BUY NOW` and `MAKE OFFER` do not render at all for a `PRODUCER` account — not disabled,
absent. Signing in as a verified producer and looking at another producer's beat gives no
purchase control and no explanation. Only `ARTIST` accounts see the buy path.

This was missed by every automated tester, because they all signed up as artists.

**Fix:** decide whether producers are allowed to buy. If they are, show the control. If they
are not, say so where the control would be, rather than rendering nothing.

**Acceptance:** a signed-in producer viewing a purchasable beat either gets a working buy
control or an explicit message explaining why they cannot buy.

---

## P18 — Seed data cannot exercise the purchase path

**Confidence: Verified.**

On a freshly seeded database **no purchase can ever succeed**. `lib/payouts.ts:110`:

```ts
export function acceptsPayments(producer: {...}): boolean {
  return Boolean(producer.stripeAccountId) && producer.payoutsStatus === 'ACTIVE'
}
```

Every user created by `prisma/seed.mjs` has `stripeAccountId = NULL` and
`payoutsStatus = NOT_STARTED`, so the gate can never open. The local database has since been
patched by hand, but `npm run seed` will not reproduce it.

Note: `stripeAccountId` carries a UNIQUE constraint, so two producers cannot share one
connected account id.

**Fix:** seed at least one producer with a Stripe test connected account id and
`payoutsStatus = 'ACTIVE'`, and seed at least one verified account of each role. Read the id
from an environment variable so no account id is committed.

**Acceptance:** after `npm run seed` on an empty database, a verified artist can reach a
working Pay button without any manual database edit.

---

## P19 — Content Security Policy console error (needs reproduction first)

**Confidence: Observed, cause NOT found. Reproduce before changing anything.**

One tester reported a console error on every page: the CSP refuses a stylesheet because
`style-src` lacks a hash, nonce or `'unsafe-inline'`, with one policy enforced and one
Report-Only.

Investigation found **no** CSP header on `/login`, no CSP meta tag in the served HTML, and no
`style-src` or `Content-Security-Policy` string anywhere in the repository. It may come from
the Next.js dev overlay rather than from application code, in which case it does not affect
production.

**Fix:** first reproduce in a production build (`npm run build && npm start`). Only if it
appears there, find the source and fix it. If it appears only in dev, close this as
not-a-bug.

**Acceptance:** either a documented conclusion that it is dev-only, or no CSP violation in a
production build.

---

## P20 — Stripe Link opt-in is pre-ticked and silently blocks payment

**Confidence: Verified, reproduced during a successful manual purchase.**

In the embedded Stripe form, the checkbox "Save my information for faster checkout"
(`input[name="linkOptIn"]`) is **ticked by default**. That makes Stripe Link's "Mobile
number" field required. With a valid card filled in, pressing Pay does nothing and the form
reports "Your phone number is incomplete". Unticking the box lets the same payment go
through immediately.

A buyer who does not want a Link account has to work out that an unrelated pre-ticked box is
what is stopping their payment. Nothing connects the dead Pay button to the phone field.

**Fix:** set the Link opt-in to unticked by default in the Checkout Form SDK options in
`components/app/purchase-modal.tsx`, or leave it ticked but make the phone requirement and
the submit failure explicit. Check what the Stripe SDK exposes for Link defaults rather than
hiding the control.

**Acceptance:** with a valid test card and nothing else filled in, pressing Pay completes the
purchase. If Link stays opted-in by default, the blocked submit names the phone field as the
reason.

---

## Appendix — tooling bug, not in this codebase

The `web-agent-testers` plugin v0.2.0 cannot compile any trace containing an accessibility
check on Windows. `scripts/a11y.ts` ships with CRLF line endings, and `sourceOf()` at
`a11y.ts:570` finds the end of a declaration with `text.indexOf("\n}\n")`, which never
matches CRLF. It returns -1, the `end < start` guard fires, and it throws
`a11y.ts has no declaration Measure`.

This has been patched locally by converting that one file to LF. A plugin update will undo
it. Worth reporting upstream; nothing to change in PROD4ME.

---

## Verification commands

```bash
# Database (port 5433, not 5432)
docker exec prod4me-postgres psql -U postgres -d prod4me -c "select ..."

# Replay the recorded tester paths
BASE_URL=http://localhost:3000 npx playwright test web-agent-testers/tests

# Route status sweep
for r in / /explore /login /signup /studio /checkout /receipts; do
  curl -s -o /dev/null -w "%{http_code} $r\n" "http://localhost:3000$r"
done
```
