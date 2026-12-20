# Requirements · prod4me

Each line is quoted from the brief, never paraphrased. A requirement leaves this list only with your own words saying why.
The last column is where the acceptance check found it and what it saw; Briefproof watches those files and warns when they change.

59 in scope · 0 set aside · updated 2026-12-20T01:54:43.986Z

| # | Quote | Status | Evidence |
|---|---|---|---|
| R01 | A signed-in artist with a verified email can press BUY NOW on a beat whose producer has a real Stripe sandbox account, press "Pay with card", and see Stripe's payment form. | done | components/app/feed.tsx, components/app/purchase-modal.tsx, app/api/checkout/route.ts, app/layout.tsx · dev, artist@test.com on Rec Beat G5K0: BUY NOW opens the modal, Pay with card shows Stripe iframe with Contact information, Email, Card, Total due $19.00, Pay |
| R02 | On a freshly seeded database that artist and that producer exist without any manual database edit. | done | prisma/seed.mjs, scripts/seed-recommendations.ts · new database, documented commands, artist login works and rec-producer-1 has an acct_ id and is ACTIVE, no SQL edit |
| R03 | The Stripe sandbox account id for the seeded producer is read from an environment variable | done | scripts/seed-recommendations.ts, .env.example · STRIPE_SANDBOX_ACCOUNT_ID; set gives acct_/ACTIVE, empty gives NULL |
| R04 | does not appear in the source code. | done | scripts/seed-recommendations.ts, .env.example · grep for the real value outside the env files finds 0 files |
| R05 | When that environment variable is not set, the seeded producer does not accept payments | done | scripts/seed-recommendations.ts, lib/payouts.ts · seeded with it empty, NULL/NOT_STARTED |
| R06 | BUY NOW on their beats is disabled. | done | scripts/seed-recommendations.ts, lib/payouts.ts, components/app/feed.tsx · dev, disabled on all 10 beats viewed |
| R07 | Running the seed again never replaces or clears a real Stripe account id that is already in the database. | done | scripts/seed-recommendations.ts · reseeded with a different value, id kept; reseeded with the value empty, id and ACTIVE kept |
| R08 | A beat only shows BUY NOW as enabled when its producer has both a Stripe account id and active payouts. | partial | lib/payouts.ts, lib/beats.ts, components/app/feed.tsx, components/app/app-shell.tsx, scripts/payouts.test.ts · correct in a fresh tab. In prod*, after payouts were removed, a reload in the same tab still showed BUY NOW enabled, because the feed is restored from sessionStorage for up to 30 minutes |
| R09 | If Stripe does not recognise the producer's account, checkout responds with status 409 | done | app/api/checkout/route.ts, components/app/purchase-modal.tsx · dev, fake acct_ id, 409 |
| R10 | the buyer reads that the producer is still finishing their payout setup. | done | app/api/checkout/route.ts, components/app/purchase-modal.tsx · modal shows "The producer is still finishing their payout setup — try again soon." |
| R11 | An artist whose email is not verified is told to verify it before they press "Pay with card". | done | components/app/feed.tsx, components/app/app-shell.tsx, app/(auth)/verify-pending/page.tsx · dev, feed shows "Verify your email to buy licenses."; BUY NOW goes to /verify-pending |
| R12 | From that message the artist can resend the verification email in one click. | partial | components/app/feed.tsx, components/app/app-shell.tsx, app/(auth)/verify-pending/page.tsx, lib/email.ts · one click on "Resend email" returned 200 and the server logged the email with its link. Email is off, so real delivery was not tried |
| R13 | The checkout endpoint still refuses a buyer whose email is not verified. | done | lib/auth-guards.ts, app/api/checkout/route.ts · POST /api/checkout, 403 EMAIL_UNVERIFIED |
| R14 | A buyer can pay without entering a phone number, or a hint beside the payment form tells them which box to untick. | partial | app/api/checkout/route.ts, components/app/purchase-modal.tsx · no phone field; a 4242 payment succeeded in a 1400px-high window. In a 1280x900 window, choosing Card pushes Stripe's Pay button to y=1098. The modal does not scroll by wheel or Tab, so it cannot be clicked |
| R15 | In dark mode, the labels "Contact information", "Email", "Payment method" and "Total due" in Stripe's form have a contrast of at least 4.5:1. | done | components/app/purchase-modal.tsx, app/globals.css · all four labels white on #0f0f0f, about 19:1 |
| R16 | In light mode, those same labels also have a contrast of at least 4.5:1. | done | components/app/purchase-modal.tsx, app/globals.css · all four labels #30313d on #f5f5f5, about 11.8:1 |
| R17 | A signed-in producer looking at another producer's beat in the feed reads that only artist accounts can buy licenses. | done | components/app/feed.tsx, components/app/app-shell.tsx · dev, "Only artist accounts can buy licenses" shown |
| R18 | A signed-in producer sees that same message on the beat's own page | done | app/beats/[id]/page.tsx · dev, shown |
| R19 | no link offering to buy. | done | app/beats/[id]/page.tsx · 0 links in the license panel |
| R20 | A producer does not see that message on their own beats in the feed. | done | components/app/feed.tsx, components/app/app-shell.tsx · rec-producer-1 on own beat, 0 occurrences |
| R21 | The checkout endpoint still refuses producers. | done | app/api/checkout/route.ts · 403 |
| R22 | Opening `/?open=beat&id=<beat id>` while signed in shows exactly that beat. | broken | components/app/app-shell.tsx, lib/feed-deep-link.ts, app/api/beats/route.ts, lib/beats.ts, scripts/deep-link.test.ts · next dev: 7 of 7 fresh tabs ended on another beat. prod*: right 7 of 7 with 30 beats; with 90 beats, 8 of 10 opens showed the wrong beat, because the link only searches the 50 newest |
| R23 | That link still shows the right beat when the normal feed finishes loading after the beat does. | broken | components/app/app-shell.tsx, lib/feed-deep-link.ts, app/api/beats/route.ts, lib/beats.ts, scripts/deep-link.test.ts · dev, /api/feed delayed 3s, wrong beat 2 of 2. Prod* right 2 of 2 with 30 beats |
| R24 | That link still shows the right beat when the same browser tab already has a saved feed session. | broken | components/app/app-shell.tsx, lib/feed-deep-link.ts, app/api/beats/route.ts, lib/beats.ts, scripts/deep-link.test.ts · dev, wrong 3 of 3. Prod* right 3 of 3 with 30 beats |
| R25 | "Open in app to buy" on a beat's page leads a signed-in artist to that same beat. | broken | app/beats/[id]/page.tsx, components/app/app-shell.tsx, lib/beats.ts · dev, G3K2 led to G3K0. Prod* right with 30 beats, wrong with 90 (G0K0 led to Bulk 60) |
| R26 | The browser title of a beat's page contains "PROD4ME" once. | done | app/beats/[id]/page.tsx, app/layout.tsx · "Rec Beat G0K1 · PROD4ME" |
| R27 | The page of a beat whose producer does not accept payments says so to guests and to signed-in artists. | done | app/beats/[id]/page.tsx, lib/beats.ts · shown to guests and to signed-in artists |
| R28 | An address for a beat that does not exist returns a 404 page. | done | app/beats/[id]/page.tsx, app/not-found.tsx · HTTP 404 and a 404 page, as guest and artist |
| R29 | A signed-in user can go to the next and previous beat with visible buttons. | done | components/app/feed.tsx, components/app/app-shell.tsx · dev, next and previous both work |
| R30 | Those buttons can be reached with Tab | done | components/app/feed.tsx, components/app/app-shell.tsx · dev, both reached |
| R31 | pressed with Enter or Space. | done | components/app/feed.tsx, components/app/app-shell.tsx · dev, both keys work on both buttons |
| R32 | The next button keeps working when the feed has to load more beats. | partial | components/app/app-shell.tsx, lib/recommendations/feed.ts, app/api/feed/route.ts, scripts/feed.test.ts · page 2 loads, also when delayed 4s. Next then goes disabled at "Beat 18" for all 4 accounts tried, with beats still unseen (11 of 29 for the artist). A page shorter than 10 returns no cursor |
| R33 | Scrolling with the mouse wheel still changes the beat. | done | components/app/feed.tsx, components/app/app-shell.tsx · dev, down and back up |
| R34 | A guest on `/explore` can use Previous and Next to go through all the beats | partial | components/app/guest-explore.tsx, components/app/feed.tsx, app/explore/page.tsx, lib/beats.ts · 30 of 30 both ways in dev. With 90 beats (prod*) the list stops at 50 |
| R35 | the counter shows the right position. | done | components/app/guest-explore.tsx, components/app/feed.tsx · 1/30 to 30/30 and back, no mismatch |
| R36 | The price on a beat in the feed has a contrast of at least 4.5:1 against what is behind it, including on the brightest cover. | done | components/app/feed.tsx · pure white cover, dev, lowest 15.1:1 |
| R37 | The enabled Previous and Next buttons have a contrast of at least 4.5:1 on the brightest cover. | done | components/app/feed.tsx · Previous lowest 19.6:1, Next lowest 21:1 |
| R38 | The price link in the feed is at least 24 by 24 pixels. | done | components/app/feed.tsx · 66x24 at 320, 390 and 1280 |
| R39 | "Forgot password?", "Sign out", "Wrong email?", the "Search people" field and the Back button in signup are each at least 24 pixels high. | done | app/(auth)/login/page.tsx, components/app/sidebar.tsx, app/(auth)/verify-pending/page.tsx, components/app/header.tsx, app/(auth)/signup/page.tsx · Forgot password? 24; Sign out 24/36/46; Wrong email? 24; Search people 24; Back 28 |
| R40 | At 320, 360 and 390 pixels wide, nothing in the `/explore` header overlaps. | done | components/app/guest-explore.tsx · no overlaps at any width |
| R41 | At those widths, "Log in" and "Sign up" in that header each stay on one line. | done | components/app/guest-explore.tsx · 1 line each at all three widths |
| R42 | "Log in" and "Sign up" stay visible on `/explore` while scrolling. | done | components/app/guest-explore.tsx · header stays at top, links uncovered |
| R43 | The banner says that no real money is charged. | done | components/app/test-mode-banner.tsx, app/layout.tsx · "Test mode — no real money is charged." |
| R44 | No screen says that payments are disabled. | done | components/app/test-mode-banner.tsx, app/layout.tsx · no such text in the source or on the signed-in screens checked |
| R45 | The banner does not cover any field, button or navigation on a 320 by 568 screen, for guests or signed-in users. | done | components/app/test-mode-banner.tsx, app/layout.tsx · guest and signed-in screens checked at 320x568, none covered |
| R46 | The button on step 2 says "Continue" until a role is chosen. | done | app/(auth)/signup/page.tsx · Continue (disabled) |
| R47 | A button says "Create account" only when pressing it creates the account. | done | app/(auth)/signup/page.tsx · Producer step 2 and Artist step 3 each added one user; Artist step 2 says Continue and adds none |
| R48 | If a total number of steps is shown, it never changes during signup. | done | app/(auth)/signup/page.tsx · no total shown ("Step 1", "Step 2", "Step 3") |
| R49 | No field changes position when a one-line message appears under Username, Phone or Email. | partial | app/(auth)/signup/page.tsx, components/app/email-check-hint.tsx · Username and Email: no movement. Phone: no message ever appears; setPhoneError is never called; entering "abc" shows nothing there. Space is reserved, but the case cannot be triggered |
| R50 | Outside production, an `@example.com` address is accepted. | done | lib/email-check.ts · dev, accounts created |
| R51 | A seeded beat plays in the feed. | done | scripts/seed-recommendations.ts, lib/dev-seed.ts, components/app/feed.tsx · audio time advances, not paused, 6s long |
| R52 | A seeded beat shows a waveform without a failed request in the browser console. | done | scripts/seed-recommendations.ts, lib/dev-seed.ts, components/app/feed.tsx, components/app/waveform.tsx · waveform drawn, console clean |
| R53 | A beat whose audio file cannot be loaded says "Preview unavailable". | partial | components/app/feed.tsx, app/beats/[id]/page.tsx · shown in the signed-in feed and after Next on /explore. Never shown on the beat's own page. In dev, not shown on the first beat when /explore loads (3 of 3); prod* shows it |
| R54 | A guest who opens `/` arrives at `/explore`. | done | app/page.tsx, lib/auth.config.ts, proxy.ts · guest who opens / arrives at /explore |
| R55 | A guest who opens `/studio` is sent to log in. | done | lib/auth.config.ts, proxy.ts · /login?callbackUrl=…/studio |
| R56 | A guest who presses "Log in" on `/explore` returns to `/explore` after signing in. | done | components/app/guest-explore.tsx, app/(auth)/login/page.tsx · Log in on /explore returns to /explore after signing in |
| R57 | A guest browsing and playing beats causes no request to `/api/events`. | done | components/app/feed.tsx, components/app/app-shell.tsx, lib/recommendations/track.ts · 0 requests over all 30 beats and 16s of playback |
| R58 | Listening events from signed-in users are still recorded. | done | components/app/feed.tsx, components/app/app-shell.tsx, lib/recommendations/track.ts, lib/recommendations/record.ts · STREAM, PLAY_50, PLAY_COMPLETE and SKIP rows in the database |
| R59 | In a production build, `/explore`, `/login`, `/signup` and a beat's page show no Content Security Policy error in the browser console. | partial | next.config.mjs, app/layout.tsx · all four pages: prod* only (startup exit bypassed, dummy values for 3 missing variables), console clean. The app sends no CSP header at all |
