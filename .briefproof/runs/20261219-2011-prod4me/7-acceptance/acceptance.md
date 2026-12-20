RUNS: yes. `pnpm install`, `pnpm exec prisma migrate deploy`, `pnpm seed`, `node --env-file=.env scripts/seed-recommendations.ts`, `pnpm exec next dev -p 3100` and `pnpm build` all work.
- `next start` exits with the supplied env files. It lists 4 missing variables: AUTH_TRUST_HOST, RESEND_API_KEY, STRIPE_CONNECT_WEBHOOK_SECRET and STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET.
- The brief requires RESEND_API_KEY to stay empty. I therefore ran the production build with dummy values for the other three and a preload script, outside the copy, that ignores that startup exit. Results seen that way are marked "prod*".

TESTS: all 11 suites pass. `feed.test.ts` (12 tests) and `rec.test.ts` (4 of 6) fail with `--env-file=.env` alone ("R2 storage is not configured"). They pass when `.env.local` is loaded too.

REQUIREMENTS:

Buying a beat
- ✓ "signed-in artist with a verified email can press BUY NOW" (producer with real sandbox account): dev, artist@test.com on Rec Beat G5K0, button enabled and opens the purchase modal.
- ✓ "press 'Pay with card'": dev, pressed, checkout started.
- ✓ "see Stripe's payment form": dev, Stripe iframe shows Contact information, Email, Card, Total due $19.00, Pay.
- ✓ "On a freshly seeded database that artist … exist[s]": new database, documented commands, login works, no SQL edit.
- ✓ "and that producer exist": same run, rec-producer-1 has an acct_ id and is ACTIVE.
- ✓ "account id … is read from an environment variable": STRIPE_SANDBOX_ACCOUNT_ID; set gives acct_/ACTIVE, empty gives NULL.
- ✓ "does not appear in the source code": grep for the real value outside the env files finds 0 files.
- ✓ "When that … variable is not set, the seeded producer does not accept payments": seeded with it empty, NULL/NOT_STARTED.
- ✓ "BUY NOW on their beats is disabled": dev, disabled on all 10 beats viewed.
- ✓ "Running the seed again never replaces … a real Stripe account id": reseeded with a different value, id kept.
- ✓ "or clears": reseeded with the value empty, id and ACTIVE kept; same for an id placed on rec-producer-2.
- ~partial "BUY NOW as enabled [only] when its producer has both a Stripe account id and active payouts": correct in a fresh tab (id+PENDING, no id+ACTIVE, neither: all disabled). In prod*, after payouts were removed, a reload in the same tab still showed BUY NOW enabled, because the feed is restored from sessionStorage for up to 30 minutes.
- ✓ "checkout responds with status 409" for an unknown account: dev, fake acct_ id, 409.
- ✓ "the buyer reads that the producer is still finishing their payout setup": modal shows "The producer is still finishing their payout setup — try again soon."
- ✓ "artist whose email is not verified is told to verify it before they press 'Pay with card'": dev, feed shows "Verify your email to buy licenses."; BUY NOW goes to /verify-pending.
- ~partial "resend the verification email in one click": one click on "Resend email" returned 200 and the server logged the email with its link. Email is off, so real delivery was not tried.
- ✓ "checkout endpoint still refuses a buyer whose email is not verified": POST /api/checkout, 403 EMAIL_UNVERIFIED.
- ~partial "A buyer can pay without entering a phone number": no phone field; a 4242 payment succeeded in a 1400px-high window. In a 1280x900 window, choosing Card pushes Stripe's Pay button to y=1098. The modal does not scroll by wheel or Tab, so it cannot be clicked (measured in prod*; the cut-off form was also seen in dev).
- ✓ Dark mode "Contact information" at least 4.5:1: white on #0f0f0f, about 19:1.
- ✓ Dark "Email": about 19:1.
- ✓ Dark "Payment method": about 19:1.
- ✓ Dark "Total due": about 19:1.
- ✓ Light mode "Contact information": #30313d on #f5f5f5, about 11.8:1.
- ✓ Light "Email": about 11.8:1.
- ✓ Light "Payment method": about 11.8:1.
- ✓ Light "Total due": about 11.8:1.

Producers looking at beats
- ✓ "producer looking at another producer's beat in the feed reads that only artist accounts can buy": dev, "Only artist accounts can buy licenses" shown.
- ✓ "sees that same message on the beat's own page": dev, shown.
- ✓ "no link offering to buy": 0 links in the license panel.
- ✓ "does not see that message on their own beats in the feed": rec-producer-1 on own beat, 0 occurrences.
- ✓ "checkout endpoint still refuses producers": 403.

Beat pages and links
- ✗ "Opening /?open=beat&id=… shows exactly that beat": two separate failures.
  - In `next dev`, 7 of 7 fresh tabs flashed the right beat, or never showed it, and ended on another one.
  - In prod* it worked 7 of 7 with 30 beats. With 90 beats, 8 of 10 opens showed the wrong beat, because the link only searches the 50 newest.
- ✗ "still shows the right beat when the normal feed finishes loading after": dev, /api/feed delayed 3s, wrong beat 2 of 2. Prod* right 2 of 2 with 30 beats.
- ✗ "still shows the right beat when the same browser tab already has a saved feed session": dev, wrong 3 of 3. Prod* right 3 of 3 with 30 beats.
- ✗ "'Open in app to buy' … leads a signed-in artist to that same beat": dev, G3K2 led to G3K0. Prod* right with 30 beats, wrong with 90 (G0K0 led to Bulk 60).
- ✓ "browser title … contains 'PROD4ME' once": "Rec Beat G0K1 · PROD4ME".
- ✓ "page of a beat whose producer does not accept payments says so to guests": shown.
- ✓ "and to signed-in artists": shown.
- ✓ "beat that does not exist returns a 404 page": HTTP 404 and a 404 page, as guest and artist.

Moving through the feed
- ✓ "go to the next … beat with visible buttons": dev, works.
- ✓ "and previous": dev, works.
- ✓ "reached with Tab": dev, both reached.
- ✓ "pressed with Enter or Space": dev, both keys work on both buttons.
- ~partial "next button keeps working when the feed has to load more beats": page 2 loads, also when delayed 4s. Next then goes disabled at "Beat 18" for all 4 accounts tried, with beats still unseen (11 of 29 for the artist). A page shorter than 10 returns no cursor.
- ✓ "Scrolling with the mouse wheel still changes the beat": dev, down and back up.
- ~partial "guest on /explore can … go through all the beats": 30 of 30 both ways in dev. With 90 beats (prod*) the list stops at 50.
- ✓ "the counter shows the right position": 1/30 to 30/30 and back, no mismatch.

Reading and tapping
- ✓ "price on a beat … at least 4.5:1 … brightest cover": pure white cover, dev, lowest 15.1:1.
- ✓ "enabled Previous … at least 4.5:1": lowest 19.6:1.
- ✓ "and Next": lowest measured 21:1 in dev.
- ✓ "price link in the feed is at least 24 by 24": 66x24 at 320, 390 and 1280.
- ✓ "Forgot password?" at least 24px: 24.
- ✓ "Sign out": 24 (verify page), 36 (sidebar), 46 (settings).
- ✓ "Wrong email?": 24.
- ✓ "Search people" field: 24.
- ✓ "Back button in signup": 28.
- ✓ "At 320, 360 and 390 … nothing in the /explore header overlaps": no overlaps at any width.
- ✓ "'Log in' … on one line": 1 line at all three widths.
- ✓ "'Sign up' … on one line": 1 line at all three widths.
- ✓ "'Log in' … stay visible … while scrolling": header stays at top, link uncovered.
- ✓ "'Sign up' stay visible": same.

Test-mode banner
- ✓ "says that no real money is charged": "Test mode — no real money is charged."
- ✓ "No screen says that payments are disabled": no such text in the source or on the signed-in screens checked.
- ✓ "does not cover any field, button or navigation on 320 by 568 … for guests": explore, login, signup, forgot, terms, beat page at three scroll positions, none covered.
- ✓ "or signed-in users": feed, leaderboard, inbox, profile, upload, dashboard, settings, studio, purchase modal, none covered.

Signing up
- ✓ "button on step 2 says 'Continue' until a role is chosen": Continue (disabled).
- ✓ "'Create account' only when pressing it creates the account": Producer step 2 and Artist step 3 each added one user; Artist step 2 says Continue and adds none.
- ✓ "If a total number of steps is shown, it never changes": no total shown ("Step 1", "Step 2", "Step 3").
- ✓ "No field changes position when a one-line message appears under Username": three messages, no movement.
- ~partial "Phone": no message ever appears under Phone. `setPhoneError` is never called; entering "abc" and leaving the field shows nothing there. Space is reserved, but the case cannot be triggered.
- ✓ "or Email": four one-line messages, no movement.
- ✓ "Outside production, an @example.com address is accepted": dev, accounts created.

Sound
- ✓ "A seeded beat plays in the feed": audio time advances, not paused, 6s long.
- ✓ "shows a waveform without a failed request in the browser console": waveform drawn, console clean.
- ~partial "audio file cannot be loaded says 'Preview unavailable'": shown in the signed-in feed and after Next on /explore. Never shown on the beat's own page. In dev, not shown on the first beat when /explore loads (3 of 3); prod* shows it.

Guests and errors
- ✓ "guest who opens / arrives at /explore".
- ✓ "guest who opens /studio is sent to log in": /login?callbackUrl=…/studio.
- ✓ "presses 'Log in' on /explore returns to /explore after signing in".
- ✓ "guest browsing and playing beats causes no request to /api/events": 0 requests over all 30 beats and 16s of playback.
- ✓ "Listening events from signed-in users are still recorded": STREAM, PLAY_50, PLAY_COMPLETE and SKIP rows in the database.
- ~partial "In a production build, /explore … no Content Security Policy error": prod* only, console clean. The app sends no CSP header at all.
- ~partial "/login": prod* only, clean.
- ~partial "/signup": prod* only, clean.
- ~partial "a beat's page": prod* only, clean.

FILES:
- press BUY NOW / Pay with card / Stripe's form: components/app/feed.tsx, components/app/purchase-modal.tsx, app/api/checkout/route.ts, app/layout.tsx
- freshly seeded artist: prisma/seed.mjs
- freshly seeded producer / id from env / not in source / not set / BUY NOW disabled: scripts/seed-recommendations.ts, .env.example, lib/payouts.ts, components/app/feed.tsx
- seed never replaces / clears: scripts/seed-recommendations.ts
- BUY NOW enabled only with both: lib/payouts.ts, lib/beats.ts, components/app/feed.tsx, components/app/app-shell.tsx, scripts/payouts.test.ts
- 409 / buyer reads: app/api/checkout/route.ts, components/app/purchase-modal.tsx
- unverified told / resend: components/app/feed.tsx, components/app/app-shell.tsx, app/(auth)/verify-pending/page.tsx, lib/email.ts
- endpoint refuses unverified: lib/auth-guards.ts, app/api/checkout/route.ts
- pay without phone: app/api/checkout/route.ts, components/app/purchase-modal.tsx
- dark and light label contrast (all 8): components/app/purchase-modal.tsx, app/globals.css
- producer message in feed / not on own beats: components/app/feed.tsx, components/app/app-shell.tsx
- producer message on beat page / no buy link: app/beats/[id]/page.tsx
- endpoint refuses producers: app/api/checkout/route.ts
- /?open=beat (all three lines): components/app/app-shell.tsx, lib/feed-deep-link.ts, app/api/beats/route.ts, lib/beats.ts, scripts/deep-link.test.ts
- "Open in app to buy": app/beats/[id]/page.tsx, components/app/app-shell.tsx, lib/beats.ts
- title once: app/beats/[id]/page.tsx, app/layout.tsx
- not accepting payments (guests, artists): app/beats/[id]/page.tsx, lib/beats.ts
- 404: app/beats/[id]/page.tsx, app/not-found.tsx
- next / previous / Tab / Enter or Space / wheel: components/app/feed.tsx, components/app/app-shell.tsx
- next loads more: components/app/app-shell.tsx, lib/recommendations/feed.ts, app/api/feed/route.ts, scripts/feed.test.ts
- guest goes through all / counter: components/app/guest-explore.tsx, components/app/feed.tsx, app/explore/page.tsx, lib/beats.ts
- price contrast / button contrast / price link size: components/app/feed.tsx
- Forgot password?: app/(auth)/login/page.tsx
- Sign out: components/app/sidebar.tsx, components/app/settings.tsx, app/(auth)/verify-pending/page.tsx
- Wrong email?: app/(auth)/verify-pending/page.tsx
- Search people: components/app/header.tsx
- Back button: app/(auth)/signup/page.tsx
- /explore header (overlap, one line, stays visible): components/app/guest-explore.tsx
- banner (all lines): components/app/test-mode-banner.tsx, app/layout.tsx
- signup button / Create account / steps / field positions: app/(auth)/signup/page.tsx, components/app/email-check-hint.tsx
- @example.com: lib/email-check.ts
- seeded beat plays / waveform: scripts/seed-recommendations.ts, lib/dev-seed.ts, components/app/feed.tsx, components/app/waveform.tsx
- Preview unavailable: components/app/feed.tsx, app/beats/[id]/page.tsx
- guest / to /explore, /studio to login: app/page.tsx, lib/auth.config.ts, proxy.ts
- Log in returns to /explore: components/app/guest-explore.tsx, app/(auth)/login/page.tsx
- no guest events / events recorded: components/app/feed.tsx, components/app/app-shell.tsx, lib/recommendations/track.ts, lib/recommendations/record.ts
- CSP (4 lines): next.config.mjs, app/layout.tsx

DOCS:
- The README's `.env` example uses port 5432, but the Docker database it starts is on 5433.
- The README says `pnpm seed` creates beats and a `producer@test.com` account. It creates neither; beats come only from `seed-recommendations.ts`.
- The README never mentions STRIPE_SANDBOX_ACCOUNT_ID (only `.env.example` and the script do). Its seed command loads `.env` only; a value in `.env.local` is picked up only because the script loads that file when R2_ENDPOINT is unset.
- README lists `pnpm start` without the 4 variables it refuses to start without. Its feed-test command fails without `.env.local`.
- README says seeded beats show "No audio" and a flat waveform. They now play and show a waveform.

CLEANUP: my servers are stopped and `prod4me_check` is dropped. `prod4me`, the containers and port 3000 were not touched. I made test-card payments in the Stripe sandbox. The seed script uploaded its fixed sample audio to the storage bucket several times. To test edge cases I edited rows only in `prod4me_check` (payout status, cover, audio key, 60 extra beats, login-limit counters).

