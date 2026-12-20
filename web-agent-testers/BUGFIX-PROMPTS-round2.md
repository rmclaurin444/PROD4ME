# PROD4ME — bug fix prompts (round 2)

Updated 19 December 2026, after re-testing the round-1 fixes with four persona testers
(Desktop Chrome, Desktop Firefox, iPhone SE, Galaxy S24), a manual signed-in browser pass,
and a read of the code. Findings: `REPORT.md`. Original prompts: `BUGFIX-PROMPTS-round1.md`.

## How to use this file

Work the open prompts in the order given. Each is self-contained: symptom, evidence, fix and
acceptance check. P1–P20 keep their round-1 numbers; P21–P24 are new. Line numbers refer to
the current uncommitted working tree and will drift as you edit.

Confidence labels:
- **Verified** — reproduced, measured, or plain from the source.
- **Observed** — seen by a tester; cause not established. Reproduce it first.

Ground rules:
- Read `AGENTS.md` first. This Next.js version differs from older ones.
- Do not undo the fixes listed under "Already fixed".
- Never commit a Stripe account id or key.
- Local database: Docker Postgres on port **5433**, database `prod4me`, user and password
  `postgres`.

## Status

| Prompt | Status |
|---|---|
| P18 Seed data and checkout | **Open — regression**, fake Stripe account |
| P15 Test-mode banner | **Open — regression**, banner is false |
| P21 Deep link opens the wrong beat | **Open — new** |
| P17 Producers cannot buy, unexplained | Open — not started |
| P7 Verification gate fires late | Open — not started |
| P20 Stripe Link pre-ticked | Open — not started |
| P6 Stripe form unreadable in dark mode | Open — not started |
| P2 Feed navigation | Partly fixed — guests only |
| P10 Signup steps | Partly fixed — button label wrong |
| P16 Explore header | Partly fixed — breaks at 320px |
| P23 Text contrast over artwork | **Open — new** |
| P13 Tap targets | Partly fixed — price link missed |
| P22 Doubled page title | **Open — new** |
| P11 Signup layout shift | Partly fixed — two messages still shift |
| P5 Beat audio | Partly fixed — waveform request fails |
| P24 Guest requests to `/api/events` | **Open — new** |
| P19 CSP console error | Open — reproduce first |
| P1, P3, P4, P8, P9, P12, P14 | Fixed — see the end of this file |

---

# Open prompts, in order

## P18 — The seeded Stripe account is fake, so checkout fails with a 502

**Confidence: Verified, reproduced in a browser. Regression from the round-1 fix.**

`scripts/seed-recommendations.ts:61` gives `rec-producer-1` the invented id
`acct_dev_rec_producer_1` with `payoutsStatus: 'ACTIVE'`. The UI therefore enables `BUY NOW`,
and checkout passes the id to Stripe as `transfer_data.destination`
(`app/api/checkout/route.ts:246`).

Signed in as `artist@test.com`: BUY NOW → Pay with card → `POST /api/checkout` returns
**502** `{"error":"Could not start checkout"}`. The server log shows
`StripeInvalidRequestError: No such destination: 'acct_dev_rec_producer_1'`.

Related problems:
- The handler at `route.ts:288` does not recognise "No such destination", so the buyer gets
  no useful explanation.
- The seed's `update` block overwrites `stripeAccountId` and `payoutsStatus` on every run, so
  reseeding destroys a working sandbox account.
- `lib/beats.ts:71` decides `producerAcceptsPayments` from `payoutsStatus` alone, while the
  server's `acceptsPayments()` in `lib/payouts.ts:110` also requires a `stripeAccountId`. The
  UI and server can disagree.
- No seed script sets `emailVerifiedAt`, so a freshly seeded artist is refused at checkout.

**Fix:**
1. Read the sandbox account id from an environment variable and document its name. When set,
   seed the producer with it as `ACTIVE`. When unset, create the producer as `NOT_STARTED`
   with no id, print a clear notice, and leave any existing real account untouched on update.
   Replace the fake id if it is already in the database.
2. `stripeAccountId` is UNIQUE, so do not give one id to two producers.
3. Seed at least one email-verified account of each role.
4. Make `lib/beats.ts` use the same rule as `acceptsPayments()`, without exposing
   `stripeAccountId` to the client.
5. Return the existing "producer is still finishing their payout setup" response for a
   missing destination account too.

**Acceptance:** with the variable set to a sandbox account that has active transfers, a
seeded verified artist reaches Stripe's payment form with no manual database edits. With it
unset, BUY NOW is disabled with its note. Reseeding never replaces a real account id. A
destination Stripe does not know returns 409 with the readable message, not 502.

---

## P15 — The test-mode banner says payments are disabled, and they are not

**Confidence: Verified. Regression from the round-1 fix.**

`components/app/test-mode-banner.tsx` now reads "Test mode — payments and payouts are
disabled. Listing prices are for reference only." Nothing in the code disables payments, and
a full Stripe sandbox purchase succeeded in round 1. The purchase modal contradicts the
banner: "Payments are in test mode. No real money is charged. Use card 4242…". One tester
read the banner and concluded that being unable to buy was expected.

**Fix:** change the copy to match the modal, for example "Test mode — no real money is
charged. Purchases use Stripe test cards." Do not disable payments to make the banner true.

**Acceptance:** the banner and modal agree, and neither says payments are disabled or beats
are free while a price is shown.

---

## P21 — "Open in app to buy" opens the wrong beat

**Confidence: Verified symptom, three attempts across two accounts. Cause from code reading;
confirm it before fixing.**

For signed-in users, `app/beats/[id]/page.tsx` links to `/?open=beat&id=<beatId>`. The app
removes the parameters from the URL but shows a different beat. Following the link for
`Rec Beat G0K0` showed `Rec Beat G4K0`. Feed share links (`feed.tsx:364`) and insights links
(`insights-panel.tsx:137`) use the same URL, so they are probably affected too.

Likely cause, in `components/app/app-shell.tsx`: `feedBeats` starts empty, so `openBeat`
(line 337) fetches `/api/beats`, puts the beat first and sets the index to 0. On mount,
`loadFeed(..., 'replace')` (line 577) is also running. If it finishes second, it replaces the
list and resets the index, discarding the requested beat. The session-restore branch at
line 570 also writes both values, so check it as well.

**Fix:** make the requested beat survive the initial feed load and the session restore. For
example, hold it as pending and apply it after the first load settles. Do not use a timeout.

**Acceptance:** `/?open=beat&id=<id>` shows exactly that beat on a cold load, with a saved
feed session in the tab, and with `/api/feed` delayed so it finishes last. Moving to the next
beat still works. Add a regression test for the delayed case.

---

## P17 — Producers get no buy control and no explanation

**Confidence: Verified. Not started; the new detail page makes it more misleading.**

`components/app/feed.tsx:748` renders the buy controls only inside `{isArtist && (`, with no
alternative. The server rejects non-artists too (`app/api/checkout/route.ts:66`, "Only
artists can purchase licenses"). A signed-in producer sees a price and nothing else, yet the
detail page offers them "Open in app to buy".

That page also hides its "This producer isn't accepting payments yet" note from everyone who
is signed in, because the condition starts with `!loggedIn`.

**Fix:** keep the server rule. In the feed, show a short message where the buy controls would
be, such as "Only artist accounts can buy licenses", but not on the producer's own beats. On
the detail page, show the same message to producers instead of the buy link, and show the
not-accepting-payments note to signed-in users too. If the product owner wants producers to
buy, that is a separate change to both UI and server; ask first.

**Acceptance:** a producer viewing someone else's beat sees the reason in both places and is
never offered a buy link. An artist's controls are unchanged.

---

## P7 — The verification gate fires at the very end of the purchase flow

**Confidence: Verified. Not started.**

An unverified artist sees BUY NOW enabled, opens the sheet, chooses a license and taps "Pay
with card". Only then does `/api/checkout` return 403 "Verify your email to purchase"
(`requireVerifiedUserStrict()` at `route.ts:63`).

**Fix:** keep the server gate. Show the requirement at the top of the purchase sheet, or on
BUY NOW, with a direct way to resend the verification email.

**Acceptance:** an unverified artist learns they must verify before tapping "Pay with card",
and can reach the resend action in one click. Verified artists see no change.

---

## P20 — Stripe Link opt-in is pre-ticked and blocks payment

**Confidence: Verified in round 1. Not started.**

In the embedded Stripe form, "Save my information for faster checkout"
(`input[name="linkOptIn"]`) is ticked by default, which makes Link's "Mobile number"
required. With a valid card entered, Pay does not go through and the form reports "Your phone
number is incomplete". Unticking the box lets the same payment succeed.

**Fix:** check the Stripe documentation for this Checkout Form SDK version for a supported way
to turn Link off or leave it unticked, either on the session (`app/api/checkout/route.ts`) or
in the form options (`components/app/purchase-modal.tsx`). The form is a cross-origin iframe,
so do not try to change it with CSS or DOM code. If no option exists, report that and add a
short hint beside the form.

**Acceptance:** a buyer who fills in only the required card and contact fields can pay without
a phone number. If Stripe offers no such option, the hint explains what to untick.

---

## P6 — Stripe's payment form is unreadable in dark mode

**Confidence: Verified in round 1. Not started.**

`components/app/purchase-modal.tsx:49` defines `APPEARANCE` as a fixed light theme with
`colorBackground: '#ffffff'` and `colorText: '#30313d'`. In dark mode, labels such as
"Contact information", "Email" and "Total due" appear dark grey on near-black.

**Fix:** derive the appearance from the app's active colour mode when the form is created. If
the user changes mode while it is open, update it using whatever the SDK supports. Do not
lose entered details.

**Acceptance:** in dark mode, "Contact information", "Email", "Payment method" and "Total due"
reach at least 4.5:1. Light mode still looks correct.

---

## P2 — Signed-in users still have no visible next/previous control

**Confidence: Verified in the DOM. Partly fixed.**

Guest Explore now has Previous, Next and an "N / M" counter, and they work across all 30
beats. `feed.tsx` shows them only when `currentIndex` and `totalCount` are passed, and only
`guest-explore.tsx` passes them. Signed-in users still rely on the wheel or a swipe.

**Fix:** show Previous and Next in the signed-in feed too. That feed is paginated, so do not
show a total as if it were final, and do not disable Next at the end of the loaded page while
more can be fetched. Keep the wheel and swipe gestures and the guest version unchanged.

**Acceptance:** a signed-in artist and producer can move forward and back using visible
controls, with Tab plus Enter or Space, including across a page boundary.

---

## P10 — Signup's step 2 button says "Create account" too early

**Confidence: Verified. Partly fixed.**

The changing "of M" was removed, so the contradiction is gone, but so is any sense of how long
signup takes. In `app/(auth)/signup/page.tsx`, `role` starts as `null` (line 27) and the step 2
button is `role === 'ARTIST' ? 'Continue' : 'Create account'` (line 430). Until a role is
chosen it says "Create account", although choosing Artist leads to a third step.

**Fix:** label the button "Continue" until a role is chosen. After that, keep "Create account"
for producers, whose signup ends there. Restore a total only where it is certain; do not bring
back one that changes mid-flow.

**Acceptance:** "Create account" appears only on a button that creates the account. Any total
shown never changes during signup.

---

## P16 — The Explore header overlaps itself at 320px

**Confidence: Verified, `runs/tom/004.png`. Partly fixed.**

The header now stays visible while scrolling. At 320px wide, though, the theme toggle covers
part of "Log in", and "Log in" and "Sign up" each wrap onto two lines.

**Fix:** make the header in `components/app/guest-explore.tsx` fit at 320px, for example with
tighter spacing, a compact logo and no wrapping in the two links. Keep both reachable.

**Acceptance:** at 320, 360 and 390px, no header items overlap, both labels stay on one line,
there is no horizontal scrolling, and targets remain at least 24px high.

---

## P23 — Feed text is hard to read over bright artwork

**Confidence: Verified, measured on one bright cover. New prompt.**

| Text | Contrast | Needed |
|---|---|---|
| "from $19" (white at 60% opacity) | 1.24:1 | 4.5:1 |
| "Previous", disabled (on `bg-black/50`) | 2.21:1 | none required, but hard to read |

Contrast depends on the cover. The disabled MAKE OFFER button uses a similar translucent style
(80% white text on 10% white), so it is at risk on bright covers; it was not measured.

**Fix:** in `components/app/feed.tsx`, make the price full white on a dark backing, and check the
neighbouring BPM and key chips too. Give Previous/Next and disabled MAKE
OFFER a darker, more solid backing. Do not change BUY NOW: its disabled state now measures
about 12:1.

**Acceptance:** on the brightest cover preset, the price and enabled controls reach 4.5:1.
Disabled controls are readable and still look disabled.

---

## P13 — The price link is too small to tap

**Confidence: Verified, measured by all four testers. Partly fixed.**

The "from $19" link to the detail page measures **50 × 14px**. Next (79 × 40), Back
(59.5 × 28) and the tag remove button (24 × 24) now pass. The round-1 fixes to "Forgot
password?", "Sign out", "Wrong email?", "Search people" and the feed tag input are in the code
but were not re-measured.

**Fix:** give the price link in `components/app/feed.tsx` at least 24px of height using
padding or `min-h-6`. Do this together with P23, which changes the same element.

**Acceptance:** the price link and every control named above measure at least 24 × 24px.

---

## P22 — Beat pages repeat the brand in the title

**Confidence: Verified. New prompt.**

The title reads "Rec Beat G0K0 · PROD4ME · PROD4ME". `app/layout.tsx:17` already adds
` · PROD4ME`, and `generateMetadata` in `app/beats/[id]/page.tsx` adds it again.

**Fix:** return `beat.title` alone.

**Acceptance:** the title is "Rec Beat G0K0 · PROD4ME". The not-found title stays "Beat not
found · PROD4ME".

---

## P11 — Two signup messages still move the form

**Confidence: Verified in code; not re-measured in a browser. Partly fixed.**

Space is now reserved for the email hint. In `app/(auth)/signup/page.tsx`, "Username
available ✓" (line 233) and the phone error (line 248) are still added to the page when they
appear, pushing down the fields below.

**Fix:** reserve space for both, as was done for the email hint. Let the username error and
the "available" message share one line.

**Acceptance:** at 320px and on desktop, no field moves when a one-line message appears or
disappears.

---

## P5 — Audio plays, but the waveform request fails

**Confidence: Verified that the request fails. Partly fixed.**

The fixture now exists: in the signed-in feed the player loaded a 6-second clip and its
position advanced. Testers still saw a CORS error for `rec/fixture.wav` on the R2 bucket. In
`components/app/feed.tsx:198`, beats without saved `peaks` are downloaded with `fetch()` to
draw the waveform. That needs a CORS rule on the bucket, whereas the `<audio>` element does
not. The error is swallowed, so the waveform falls back to a placeholder.

**Fix:** prefer saving `peaks` for the seeded beats so the browser need not download the file
twice. If real uploads can also lack `peaks`, the bucket needs a CORS rule allowing `GET` from
the app's origins; that is a Cloudflare setting, so tell the owner instead of working around
it. Also show "Preview unavailable" when the audio itself fails to load.

**Acceptance:** seeded beats show a real waveform with no CORS error. A beat whose audio file
is missing says "Preview unavailable".

---

## P24 — Guests trigger a 401 from `/api/events`

**Confidence: Verified. New prompt.**

Testers saw repeated 401 responses from `/api/events` while signed out. The shared `Feed`
component sends listening and tag events through `lib/recommendations/track.ts`, and the
endpoint requires a session. Nothing breaks, but it fills the console and hides real errors.

**Fix:** do not send these events from guest Explore. Keep the endpoint's session check.

**Acceptance:** a guest can browse and play beats with no `/api/events` request. Signed-in
events are still recorded.

---

## P19 — Content Security Policy console error

**Confidence: Observed, cause not found. Reproduce before changing anything.**

The iPhone (WebKit) tester saw it again: a stylesheet refused by `style-src`, plus a
Report-Only version. Round 1 found no CSP header on `/login`, no CSP meta tag and no CSP string
in the repository. It may come from the development tools or the test browser.

Check one more error at the same time: in Firefox, `/beats/nonsense` logs "Encountered a script
tag while rendering React component". The 404 page itself displays correctly.

**Fix:** check both in a production build (`npm run build`, then `npm start`). Fix only what
appears there.

**Acceptance:** a short note saying whether each is development-only, or neither error in a
production build.

---

# Already fixed — do not redo

| Prompt | What was checked |
|---|---|
| P1 Guests sent to login | `/` redirects guests to `/explore`; `/studio` still redirects to `/login` |
| P3 No beat page | `/beats/<id>` shows license options, terms and price; a bad id returns 404. Follow-ups: P17, P21, P22 |
| P4 Links lose their destination | Log in and the detail page carry the right `callbackUrl`; the logo goes to Explore. Producer-name link changed in code, not clicked. Return after sign-in not tested |
| P8 Verification copy | Text corrected in code; page not opened |
| P9 Disabled BUY NOW | About 12:1, with a readable 12px note |
| P12 Banner covers content | Now in the page flow; covered nothing on the pages tested at 320px. The signed-in mobile feed was not tested |
| P14 Test emails rejected | `@example.com` accepted outside production; placeholder changed |

---

# After fixing

```bash
npx tsc --noEmit
BASE_URL=http://localhost:3000 npx playwright test web-agent-testers/tests
```

The Playwright command needs `@playwright/test` installed. Some recorded tests date from round
1 and describe the old behaviour, so check whether a failure means a bug or an outdated test.
Review `arjun-next-button.spec.ts` and `ines-explore-prev-next.spec.ts` by hand: a counter
check was refused while each was being recorded.

The persona testers cannot sign in until `web-agent-testers/accounts.json` exists. It must name
environment variables, never contain passwords. Until then, check P2, P6, P7, P17, P18, P20 and
P21 in a signed-in browser.
