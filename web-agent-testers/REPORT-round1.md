# PROD4ME — persona tester report

Site `http://localhost:3000` (local dev), 19 December 2026. Four testers: **nadia** (Desktop
Chrome, en-GB), **ines** (Desktop Firefox, es-ES), **tom** (iPhone SE, en-GB), **arjun**
(Galaxy S24, en-IN, increased contrast). Firefox, Chromium and WebKit all started.

No tester completed a purchase. One tester (arjun) created an account and reached the Buy
button; it was disabled.

Findings marked **[verified]** were checked against the code or the database after the run.

---

## Problems, most serious first

### 1. Nobody can buy anything: no seeded producer can accept payments
**[verified]** Seen by arjun (Galaxy S24), and it is why nadia and ines found no buy path.

`BUY NOW` and `MAKE OFFER` render but do nothing; arjun's click timed out after 10s. The
only explanation on screen is 10px text: "This producer isn't accepting payments yet."

Root cause is **seed data, not code**. `lib/payouts-route.ts:61` gates purchase on
`stripeAccountId` **and** `payoutsStatus === 'ACTIVE'`. Every seeded user has
`stripeAccountId = NULL` and `payoutsStatus = NOT_STARTED`, so the gate can never open on a
fresh local database. Screenshot: `runs/arjun/023.png`.

Fix for local testing: seed one producer with a Stripe test account id and
`payoutsStatus = 'ACTIVE'`. Separately, the disabled state needs to explain itself above
10px.

### 2. The feed gives no discoverable way to reach the next beat or a beat page
Seen by nadia (Chrome), ines (Firefox) and arjun (Android).

All three saw exactly one beat, "Rec Beat G5K4", and reported the feed as empty beyond it.
Clicking the title, the price and the tags did nothing.

**[verified] — and the testers' framing needs correcting.** The data is fine: `/explore`
loads all 30 beats and ships them to the browser. `components/app/guest-explore.tsx:39`
holds an `index` and renders one beat at a time, advanced by `onNext`
(`components/app/feed.tsx:235`). So one-beat-at-a-time is **by design**; what is missing is
any control the testers could find to advance it. Three testers on three devices each
concluded the catalogue was one beat deep.

There is also **no beat detail route** in `app/` — only `api/beats` and
`api/comments/[beatId]` — so "open the beat to read the licence" has nowhere to go. An
accountant persona could not compare licence tiers or read any terms: the sole price
signal is "from $19". Screenshots: `runs/nadia/003.png`, `runs/ines/002.png`.

### 3. Guests land on the login wall, not on the public page built for them
**[verified]** Seen by tom (iPhone SE), and it shaped every tester's route.

`GET /` returns `307 → /login?callbackUrl=...`. The first screen a visitor sees is
"Welcome back / Log in", which never says what PROD4ME sells. Yet `app/explore/page.tsx`
is explicitly the guest entry point — its own metadata reads "Discover and preview beats on
PROD4ME — no account needed" and its comment calls it the "Public, read-only entry point
for guests".

The public page exists; the front door does not point at it. Tom could not work out what
the site sells in two minutes. Screenshot: `runs/tom/001.png`.

### 4. Beat audio 404s, so nothing can be previewed
Seen by nadia, ines and arjun — every tester who reached the feed.

`prod4me-private/rec/fixture.mp3` on the R2 bucket returns HTTP 404 on every load. The
player shows `0:00 / 0:00` or "No audio" and logs a console error. A buyer cannot listen
before buying. Almost certainly missing seed data rather than player code.

### 5. The fixed test-mode banner covers form fields and navigation on phones
Seen by tom (320x568) and arjun (Galaxy S24).

The yellow "make your beats free for now, we are still in test mode" banner is fixed to the
bottom and hides the Phone and Email fields and the Continue button until the user scrolls.
On arjun's feed the bottom nav's "Discover" label overlaps its logo button, and the
"Following / For You" tabs overlap the search box and the settings button.
Screenshots: `runs/tom/002.png`, `runs/arjun/021.png`.

### 6. Content Security Policy blocks a stylesheet on every page
Seen by tom. The `style-src` directive carries no hash, nonce or `'unsafe-inline'`, so a
stylesheet is refused. One policy is enforced and one is Report-Only, so this logs a
console error on every page load.

### 7. Signup step counter contradicts itself
Seen by arjun: the form reads "Step 1 of 2", then "Step 2 of 2", then "Step 3 of 3".

### 8. The signup form shifts under the user as it validates
Seen by tom and arjun. An optional Phone field appears once the username is entered, and
validation messages push the form down. Tom's email went into the Phone field because the
layout moved mid-typing.

### 9. Tap targets under the 24px minimum
Measured by tom and arjun with `wat bug size`, confirmed by nadia and ines:

| Control | Size | Page |
|---|---|---|
| Forgot password? | 122 x 16 | /login |
| Back | 59.5 x 20 | /signup step 2 |
| Sign out | 48 x 16 | feed |
| Wrong email? | 270 x 16 | /verify-pending |
| Search people | 98 x 20 | feed |
| Tag input | ~20 high | upload |
| Remove tag | 12 x 12 | upload |

Ringed screenshot: `runs/tom/016.png`.

### 10. The DISABLED BUY NOW fails contrast badly
Seen by arjun: `#3d3d3d` on `#666666` is **1.88:1**, against the 4.5:1 needed.
Screenshot: `runs/arjun/023.png`.

**Corrected after a re-test.** That figure is the *disabled* state only. Measured again in
its enabled state the same button is **21:1** (#000000 on #ffffff) and passes. Only the
disabled treatment needs work; the enabled button is fine.

### 11. /verify-pending overstates what works unverified
Seen by arjun. The page says "everything else works without it", but purchase is gated on
verification. The flow lets you skip verifying and only blocks you at Buy.

### 12. Header links send guests to login with a callback that loses the destination
Seen by nadia (producer name "rec_producer_1") and ines (the PROD4ME logo). Both land on
`/login?callbackUrl=%2Fexplore` — not a producer profile, not home, and the callback
returns to the feed rather than to what was clicked.

### 13. Smaller things
- **Free vs paid is contradictory** (nadia): the banner says beats are free in test mode
  while the card says "from $19".
- **The header scrolls away** (nadia): after 102px, Log in, Sign up and the nav are gone.
- **`@example.com` addresses are rejected** (tom, ines, arjun): "That email domain can't
  receive mail." Correct behaviour, but it blocks made-up test addresses while the
  placeholder itself reads `you@example.com`. A gmail.com address passes.

---

## Follow-up: the purchase path does work end to end

The original run could not buy anything, so the purchase path was never exercised. After
the blockers were cleared it was driven manually, signed in, and it completed.

What was cleared first:

- Two seeded producers were given real Stripe sandbox connected accounts and
  `payoutsStatus = ACTIVE`, so `acceptsPayments()` passes. `stripeAccountId` is UNIQUE, so
  each producer needs its own account id.
- Two seeded accounts were marked email-verified, which clears the 403 at `/api/checkout`.

**A third gate none of the testers found: role.** `BUY NOW` and `MAKE OFFER` do not render
at all for a `PRODUCER` account — not disabled, absent. Only `ARTIST` accounts see the buy
path. Every tester signed up as an artist, so all four missed it.

The completed purchase, verified at Stripe rather than from the screen:

- Checkout session `complete`, `payment_status: paid`, `livemode: false`, $19.00 USD
- `pi_3UoWTlDHQ9ERcnuW1B1IMcXd` — **succeeded**
- `transfer_data.destination` = the producer's connected account
- `application_fee_amount` = 228 ($2.28, 12% of $19)
- Local `Payment` row `SUCCEEDED`; a `NON_EXCLUSIVE` `License` row was written for 1900 cents
- The app redirected to `/checkout/success` and showed "Payment complete. Your license is
  granted and the beat is now in your library."

So the server, Stripe and the licence grant are all sound. What stands in a buyer's way is
the three gates above and the form problems below.

**One new blocker found while paying.** In the Stripe form, "Save my information for faster
checkout" (`linkOptIn`) is **ticked by default**. That makes Stripe Link's "Mobile number"
field required, and the form refuses to submit with "Your phone number is incomplete" until
the box is unticked. A buyer who does not want a Link account has to notice the tick and
clear it, with nothing explaining why payment is blocked.

---

## What works well

`/explore` loads fast and renders cleanly in Chromium, WebKit and Firefox, with BPM, key,
tags and producer clear on the card. The dark theme holds up. Signup is quick, its role and
genre steps read well, and the live "Username available ✓" check responds promptly. The
320px layout never scrolled sideways. **No Firefox-specific break appeared.**

---

## Tests written

In `web-agent-testers/tests/`, replayable with Playwright alone:

| File | Path it guards | Bug checks |
|---|---|---|
| `nadia-browse-and-buy.spec.ts` | /explore, clicks title and price, scrolls, clicks producer, lands on /login | none recorded |
| `ines-browse-beat-blocked.spec.ts` | /explore, tries beat and price, ends at the login redirect | none recorded |
| `ines-signup-form.spec.ts` | signup step 1, shows the email-domain error | none recorded |

Two further paths were recorded as traces but **failed to compile**:
`arjun-signup-to-buy.trace.json` (the signup-to-Buy route, with the BUY NOW contrast check)
and `tom-signup-start.trace.json` (signup with the Back size check).

**[verified] This is a Windows bug in web-agent-testers 0.2.0, not in this site.**
`scripts/a11y.ts` ships with CRLF line endings; `sourceOf()` at `a11y.ts:570` locates the
end of a declaration with `text.indexOf("\n}\n")`, which never matches CRLF. It returns -1,
so the guard `end < start` fires and throws `a11y.ts has no declaration Measure`. Any trace
carrying an accessibility check therefore cannot compile on Windows. Converting that one
file to LF endings fixes it until the plugin updates.

Replay:

```
npm install -D @playwright/test && npx playwright install
BASE_URL=http://localhost:3000 npx playwright test web-agent-testers/tests
```
