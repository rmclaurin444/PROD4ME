# PROD4ME — regression test of the coding agent's fixes (round 2)

Site: `http://localhost:3000` · 19 December 2026 · four personas, three browser engines:
`nadia` (Desktop Chrome, en-GB), `tom` (iPhone SE 320×568, WebKit, en-GB),
`arjun` (Galaxy S24, Chromium, en-IN, increased contrast), `ines` (Desktop Firefox 155, es-ES).

Round 1's report is kept alongside this one as `REPORT-round1.md`, and its screenshots as
`runs-round1/`. This round's screenshots are in `runs/`.

A fifth, signed-in pass was driven by hand after the personas finished, because no test accounts
are configured for them. It is reported in section 12.

## Scope

This round checked only what the coding agent changed, plus whatever the testers hit on the
way. The changes under test, read from the working-tree diff (16 files, ~196 insertions):

| Round-1 prompt | Change made | Verdict |
|---|---|---|
| P1 guests bounced to login | `'/'` added to `PUBLIC_PATHS`, with an exact-match special case so it does not make every path public | **Fixed** |
| P2 no way to reach the next beat | Visible Previous / Next buttons and an `N / M` counter in `components/app/feed.tsx` | **Fixed for guests only** (see 12) |
| P3 no beat detail page | New `app/beats/[id]/page.tsx` plus `getBeat()` in `lib/beats.ts` | **Fixed**, two defects (see 6 and 12) |
| P4 links lose their destination | `encodeURIComponent` on every `callbackUrl`, logo is a real link, poster link carries `?user=` | **Fixed** |
| P5 beat audio 404s | Seed now uploads a fixture WAV and backfills the old `.mp3` key | **Partly fixed** — audio plays, waveform request fails (see 4) |
| P6 Stripe form light-on-dark | — | **Not attempted** |
| P7 verification gate fires at the end | — | **Not attempted** |
| P8 verify-pending overclaims | Copy rewritten | **Fixed** |
| P9 disabled BUY NOW unreadable | Solid disabled colours replace `opacity-40` | **Fixed** — measured 12:1 signed in (see 12) |
| P10 step counter contradicts itself | "of M" deleted from all three steps | **Fixed by deletion**, new defect (see 5) |
| P11 form shifts while typing | `min-h-4` wrapper reserves the email hint's space | **Partly fixed** — username and phone messages still shift the form (from code) |
| P12 fixed banner covers content | Banner moved into normal document flow | **Fixed** |
| P13 tap targets under 24px | `min-h-6` / `min-h-9` / `min-h-10` / `min-h-11` added across nav, buttons and inputs | **Mostly fixed**, one miss (see 3) |
| P14 test emails rejected | `example.com` accepted when `NODE_ENV !== 'production'` | **Fixed** |
| P15 contradictory pricing message | Banner rewritten | **Replaced one false claim with another** (see 2) |
| P16 header scrolls away | Explore header is now `sticky top-0` | **Fixed on desktop**, breaks at 320px (see 7) |
| P17 buying gated on role, silently | — | **Not attempted**, re-confirmed in a browser (see 12) |
| P18 seed cannot exercise purchase | `rec-producer-1` seeded with `payoutsStatus: ACTIVE` | **Fixed badly** — it now breaks checkout (see 1) |
| P19 CSP console error | — | **Not attempted**, still reproducing |
| P20 Stripe Link pre-ticked | — | **Not attempted** |

Five changes are also pure additions no prompt asked for: the test-mode banner copy, the
`?user=` poster link, the beat-title link, the `View license options and terms` link, and the
fixture-audio upload.

`npx tsc --noEmit` is clean. The dev server log shows the checkout error described in finding 1.

---

## Problems, most serious first

### 1. The seed's fake Stripe account turns a blocked purchase into a crashed one

**Confidence: reproduced in a browser, signed in. The whole chain was observed.**

`scripts/seed-recommendations.ts` now seeds `rec-producer-1@prod4me.dev` with
`stripeAccountId: 'acct_dev_rec_producer_1'` and `payoutsStatus: 'ACTIVE'`. Confirmed in the
local database.

That identifier is not a real Stripe connected account. The UI flag
(`lib/beats.ts:71`) only checks that payouts are `ACTIVE`, so it now enables `BUY NOW`, and
`acceptsPayments()` in `lib/payouts.ts` only checks that some account id is also present. But `app/api/checkout/route.ts:153` reads that same value straight into
`transfer_data: { destination }` at line 246, so Stripe is asked to pay out to an account that
does not exist and answers `No such destination: acct_dev_rec_producer_1`.

The route's own fallback at line 288 matches on `/destination account|capabilities enabled|stripe_transfers/i`,
which that message does not match, so the buyer gets a generic failure instead of the written
explanation.

**Reproduced end to end**, signed in as `artist@test.com` (verified, `ARTIST`) against a
`rec_producer_1` beat:

1. `BUY NOW` renders **enabled** (`disabled=false`, white on black, 88×32).
2. It opens the purchase modal, which reads "Payments are in test mode. No real money is
   charged. Use card 4242 4242 4242 4242, any future date, and any CVC."
3. "Pay with card" calls `POST /api/checkout`, which answers **502**
   `{"error":"Could not start checkout"}`.
4. The modal shows the bare string "Could not start checkout" and nothing else.
5. The dev server log carries the real cause:
   `StripeInvalidRequestError: No such destination: 'acct_dev_rec_producer_1'`, thrown at
   `app/api/checkout/route.ts:228`.

No card details were entered and no payment was attempted beyond session creation, which
Stripe rejected. The attempt did leave one `FAILED` row in the local `Payment` table.

Before the change, a buyer saw an honest "this producer isn't accepting payments yet". After it,
the buyer gets as far as checkout and then hits an unexplained error. That is a worse outcome.

**What it should be:** either seed a real sandbox connected account id, or leave the fixture
producers inactive and seed a separate, clearly-marked producer whose id comes from an
environment variable. Also widen the error match at `route.ts:288` to cover `No such destination`.

### 2. The test-mode banner now states something untrue

**Confidence: verified.**

The banner reads: *"Test mode — payments and payouts are disabled. Listing prices are for
reference only."* Every tester read it, and `arjun` explicitly reasoned from it that being unable
to buy was expected behaviour rather than a bug.

Payments are not disabled. There is no kill switch anywhere in the codebase — a search for
`PAYMENTS_DISABLED`, `DISABLE_PAYMENTS` and `TEST_MODE` finds only email-copy constants.
`/api/checkout` still creates real Stripe Checkout sessions, and in round 1 a full purchase
completed end to end against Stripe (payment intent succeeded, destination charge, 12% platform
fee, local `Payment` and `License` rows written).

The app contradicts itself on one screen: the banner at the top says payments are disabled,
while the purchase modal directly below it says "Payments are in test mode. No real money is
charged. Use card 4242 4242 4242 4242, any future date, and any CVC." Both were present in
the page text at the same time.

P15 asked for the contradiction between "free" and "$19" to go away. It did — and was replaced
by a false statement that also teaches testers to dismiss real payment bugs.

**What it should be:** say what is actually true, e.g. "Test mode — payments run against Stripe's
test environment. No real money moves."

### 3. The "from $19" price link is a 50×14 px tap target

**Confidence: verified, measured by all four testers independently.**

The price was made into a link to the new detail page, but inherits the surrounding small text:
50×14 px, against the 24 px minimum that P13 set out to fix. The beat title next to it is a large
target; the price is not.

Screenshots: `runs/arjun/002.png`, `runs/tom/003.png`, `runs/nadia/009.png`.

### 4. Audio plays, but the waveform request still fails

**Confidence: verified.**

The testers saw a `fetch` of `rec/fixture.wav` from R2 fail with a CORS error. That request is
not playback: `components/app/feed.tsx:198` downloads the file to draw a waveform for beats with
no saved `peaks`. In the signed-in pass the player loaded the 6-second clip and its position
advanced, so the audio itself works. The waveform falls back to a placeholder.

The fixture is uploaded only when the R2 variables are set; otherwise the seed prints a warning
and continues.

### 5. Signup's step-2 button says "Create account" before it is true

**Confidence: verified by inspection, seen by `tom`.**

`app/(auth)/signup/page.tsx:27` starts `role` as `null`. Line 430 renders
`{role === 'ARTIST' ? 'Continue' : 'Create account'}`. With no role chosen yet — which is the
state the user is in when they arrive at step 2 and read the button — the button reads
"Create account". Choosing Artist then sends them to step 3 (genres) instead.

`tom` reported exactly this and said it reads as if the account already exists.

This is a side effect of how P10 was fixed. Deleting "of M" removed the wrong number but also
removed any sense of how long signup is, leaving the button label as the only clue — and that
label is wrong until a role is picked.

**What it should be:** compute the real total (`role === 'ARTIST' ? 3 : 2`, defaulting to 3 until
chosen) and restore "Step N of M", or at minimum label the button "Continue" whenever `role` is
`null`.

### 6. Beat detail pages have a doubled brand in the title

**Confidence: verified by inspection, seen by `nadia` and `ines`.**

Titles read "Rec Beat G5K4 · PROD4ME · PROD4ME". `app/layout.tsx:17` sets
`template: '%s · PROD4ME'`, and the new `app/beats/[id]/page.tsx:20` returns
`` `${beat.title} · PROD4ME` ``, so the brand is appended twice. The page should return
`beat.title` alone. The 404 branch (`'Beat not found'`) is correct.

Screenshot: `runs/nadia/011.png`.

### 7. The sticky Explore header overlaps itself at 320 px

**Confidence: verified on iPhone SE. Desktop is fine.**

After scrolling on Explore at 320 px wide, the theme toggle sits on top of the "Log in" link,
which is partly hidden behind it. `ines` confirmed the header stays visible and does not overlap
on desktop Firefox, and `nadia` saw no overlap in Chrome, so this is specific to the narrowest
phone.

Screenshot: `runs/tom/004.png`.

### 8. Low contrast on the feed's overlay text

**Confidence: measured, but measured over a translucent surface — read with care.**

`arjun` and `nadia` both measured text on the feed against the bright beat artwork behind it:

- "from $19" — 1.24:1 (#e6f5b4 on #c0e543), against 4.5:1 required
- "Previous", disabled on beat 1 — 2.21:1 (#dbe2c0 on #86a02f)

The sampled background is the beat's cover gradient, not a fixed colour: the new Previous/Next
buttons use `bg-black/50` with `backdrop-blur`, so their effective contrast changes with every
cover. On a bright cover like this one, it fails. The disabled Previous is the worse case by
design (it is meant to look inert), but "from $19" is live text that should always be readable.

This is not a regression — overlay text on artwork predates the change — but the new buttons
inherit the problem, and `arjun`, who browses with increased contrast on, could not read them.

**What it should be:** give the overlay controls an opaque or much darker backing
(`bg-black/80` or a solid surface token) rather than relying on the artwork behind them.

### 9. Console noise on every page

**Confidence: verified.**

- `/api/events` returns 401 for every signed-out guest, on every page. Harmless but constant.
- The `style-src` CSP error from round 1 is still there (`tom`, on WebKit), including a
  `[Report Only]` variant. P19 is still unreproduced in a production build.
- `/beats/nonsense` logs a Firefox error: "Encountered a script tag while rendering React
  component". The 404 renders correctly regardless.
- On Explore the theme toggle mounts late and shifts the accessibility tree, so any test that
  clicks by element position can hit the wrong control. Hydration timing; affects test
  reliability more than users.

### 10. The personas could not sign in

**Confidence: n/a — blocked for the personas; covered separately (see 12).**

`web-agent-testers/accounts.json` does not exist, so no persona could sign in, and everything
behind the login wall fell outside their reach. Those checks were done by hand instead, in a
separate signed-in pass recorded in section 12.

To unblock the next round, add `web-agent-testers/accounts.json` naming environment variables
(never values) for an artist account and a producer account, and set those variables in the
environment Claude Code runs in. The seeded accounts are `artist@test.com` (verified, `ARTIST`)
and `rec-producer-1@prod4me.dev` / `rec-producer-2@prod4me.dev` (`PRODUCER`).

### 11. Minor

- The counter shows "1 / 30" visually and "Beat 1 of 30" to a screen reader. Consistent in
  meaning, inconsistent in wording. Both `nadia` and `ines` noticed.
- `arjun` and `nadia` reported the banner missing on some signup steps or `/login`. It is in the
  normal page flow and was present on `/login` in the signed-in pass, so it had probably
  scrolled out of view.
- The 404 page's "Back to PROD4ME" goes to `/`, which redirects to `/explore`. It works; the
  double hop reads oddly (`ines`).
- `tom` filled "Tom Plumber" into the Name field and it held only "Tom". He flagged this as
  possibly caused by how the automation fills fields — round 1 confirmed a fill bug in that
  tool. Treat as unconfirmed.

### 12. Signed-in pass: what the personas could not reach

This pass was driven by hand in a real browser, signed in as `artist@test.com` (verified,
`ARTIST`) and then as `rec-producer-1` and `rec-producer-2` (`PRODUCER`). It covers the checks
section 10 lists as blocked, and turned up one further defect.

**P9 — fixed, and measurably so.** On a beat whose producer is not accepting payments, the
disabled `BUY NOW` computes to `#262626` text on `#e5e5e5`, which is **12:1** — comfortably past
the 4.5:1 threshold, and a real improvement on the old `opacity-40`. The note beside it,
"This producer isn't accepting payments yet.", is white on 70% black and reads clearly.

`MAKE OFFER` in its disabled state is the weaker half: white at 80% opacity on white at 10%,
composited over the beat artwork. On a dark cover it reads; on a bright one it will not. It has
the same translucency problem as the new Previous/Next buttons (see 8).

**P2 — fixed for guests only.** The visible Previous / Next buttons and the `N / M` counter come
from props that only `components/app/guest-explore.tsx` passes. A signed-in user's feed renders
no such controls at all: confirmed in the DOM, zero buttons matching previous/next. Navigation
there is still wheel and swipe only, which is exactly the complaint P2 was raised about. The
gesture does work — wheeling over the feed advanced through beats correctly — but nothing on
screen says so.

**P17 — unchanged, and now actively misleading.** `components/app/feed.tsx:748` is still
`{isArtist && (` with no else branch. Signed in as `rec-producer-2`, viewing `rec-producer-1`'s
purchasable $19 beat, there is no buy control, no disabled control, and no text anywhere
explaining why. Worse, the new detail page offers these producers a button reading
**"Open in app to buy"** — a promise the app does not keep for them.

**New defect: the detail page's signed-in call to action opens the wrong beat.** For a signed-in
visitor, `app/beats/[id]/page.tsx:36` points the call to action at `/?open=beat&id=<beatId>`.
`components/app/app-shell.tsx:431` does handle that parameter — it strips it from the URL and
calls `openBeat(beatId)` — but the requested beat never appears. Observed three times, across
two accounts: following "Open in app to buy" for `Rec Beat G0K0` landed on `Rec Beat G4K0`,
a different beat by the same producer, and two direct navigations to `/?open=beat&id=<id>` likewise showed an
unrelated beat. The parameter is consumed, so the handler runs; the beat is present in
`/api/beats`, so the lookup at `app-shell.tsx:347` should find it.

The likely cause, supported by the code, is a race: `openBeat` prepends the beat and sets the index to 0, and the feed's
own initial load (`app-shell.tsx:577`) then replaces `feedBeats`, leaving index 0 pointing at
something else. The timing itself was not captured.

This matters more than it looks: the detail page is the agent's own new work, and its primary
call to action for every signed-in visitor does not do what it says.

---

## What works well

The core of the round-1 report is genuinely fixed. `/` reaches the public feed for all four
personas with no login bounce. The feed's one-beat-at-a-time design now has real navigation:
`ines` stepped all 30 beats forward and back, the counter stayed correct, and both buttons
disable correctly at the ends. The new detail page is the strongest addition — license options,
readable small print, a preview player and a correct `callbackUrl` on its call to action,
with a proper 404 for a bad id. The banner no longer covers anything on any screen or device.
`example.com` signups now work, which unblocks automated testing entirely.

## The tests

20 tests in `web-agent-testers/tests/`, all matching their traces (`wat compile --check` passes).

| File | Path it guards | Known bugs recorded |
|---|---|---|
| `nadia-explore-to-beat-detail.spec.ts` | root → Next → View license → log-in CTA | none |
| `nadia-price-link-and-contrast.spec.ts` | price link opens the detail page | none |
| `nadia-signup-example-com-steps.spec.ts` | signup steps 1–3 on `example.com` | none |
| `nadia-browse-and-buy.spec.ts` | browse toward a purchase | none |
| `tom-explore-beat-detail.spec.ts` | root → Explore → Prev/Next → detail → CTA, at 320px | none |
| `tom-signup-example-com.spec.ts` | signup 1–3, with size checks on Back and the tag chip X | none |
| `tom-signup-start.spec.ts` | signup entry | none |
| `arjun-buy-path-detail.spec.ts` | Explore → detail → CTA | small "from $19" target; "Previous" contrast |
| `arjun-next-button.spec.ts` | Next advances the counter | **see caveat below** |
| `arjun-signup-example-com.spec.ts` | `example.com` signup to step 2 | none |
| `arjun-signup-to-buy.spec.ts` | signup toward a purchase | none |
| `arjun-buy-now-unverified.spec.ts` | buy attempt while unverified | none |
| `ines-explore-prev-next.spec.ts` | Next through to 30/30 and back | **see caveat below** |
| `ines-beat-detail-cta.spec.ts` | detail page and its login CTA | intended bug check not stored |
| `ines-beat-nonexistent.spec.ts` | `/beats/nonsense` → 404 → Back | none |
| `ines-beat-links.spec.ts` | title and price links open the detail page | none |
| `ines-login-callback.spec.ts` | Log in carries `callbackUrl=%2Fexplore` | none |
| `ines-signup-example-com.spec.ts` | `example.com` signup to step 2 | none |
| `ines-signup-form.spec.ts` | signup form fields | none |
| `ines-browse-beat-blocked.spec.ts` | browsing while blocked from buying | none |

**Caveat on two tests.** `arjun` reported that an `expect visible "Beat 2 of 30"` check was
refused when recorded, and `ines` reported the same for `expect "Beat 29 of 30"`. Those two
traces may carry a wrong or missing assertion. `arjun-next-button.spec.ts` and
`ines-explore-prev-next.spec.ts` should be reviewed by hand before anyone relies on them in CI.
`ines-beat-detail-cta.spec.ts` has an intended bug check that was not accepted, so no bug is
stored for that step.

## Replaying

```
npm install -D @playwright/test && npx playwright install
BASE_URL=http://localhost:3000 npx playwright test web-agent-testers/tests
```

A test fails when the site no longer behaves as the persona saw it. A check recorded as a known
bug does not fail the test — it shows as "known bug" while the bug is present and "bug fixed"
once it is gone, so `arjun-buy-path-detail.spec.ts` is the one to watch when fixing the price
target and the Previous contrast.
