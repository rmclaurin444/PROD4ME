# What the base run delivered

Base run: .briefproof/runs/20261219-2011-prod4me

# Requirements · prod4me

Each line is quoted from the brief, never paraphrased. A requirement leaves this list only with your own words saying why.
The last column is where the acceptance check found it and what it saw; Briefproof watches those files and warns when they change.

59 in scope · 0 set aside · updated 2026-12-20T22:19:42.758Z

| # | Quote | Status | Evidence |
|---|---|---|---|
| R01 | A signed-in artist with a verified email can press BUY NOW on a beat whose producer has a real Stripe sandbox account, press "Pay with card", and see Stripe's payment form. | done | components/app/purchase-modal.tsx, app/api/checkout/route.ts, components/app/feed.tsx, components/app/app-shell.tsx · /api/checkout 201; Stripe form loaded with Contact information, Email, Payment method, Total due |
| R02 | On a freshly seeded database that artist and that producer exist without any manual database edit. | done | prisma/seed.mjs, scripts/seed-recommendations.ts · after seeds, artist@test.com verified and rec-producer-1 ACTIVE with acct id, no manual edits |
| R03 | The Stripe sandbox account id for the seeded producer is read from an environment variable | done | scripts/seed-recommendations.ts, .env.example · seed reads STRIPE_SANDBOX_ACCOUNT_ID |
| R04 | does not appear in the source code. | done | scripts/seed-recommendations.ts, .env.example · grep of the id across the copy (excl. node_modules) matched only .env.local |
| R05 | When that environment variable is not set, the seeded producer does not accept payments | done | scripts/seed-recommendations.ts, lib/payouts.ts, components/app/feed.tsx, app/beats/[id]/page.tsx · --clean + seed with var empty: rec-producer-1 NOT_STARTED, null id; beat page says not accepting payments |
| R06 | BUY NOW on their beats is disabled. | done | scripts/seed-recommendations.ts, lib/payouts.ts, components/app/feed.tsx, app/beats/[id]/page.tsx · with var empty, feed BUY NOW disabled |
| R07 | Running the seed again never replaces or clears a real Stripe account id that is already in the database. | done | scripts/seed-recommendations.ts, prisma/seed.mjs · re-seed with var unset, pnpm seed, and test re-seeds all left the id equal to env value and ACTIVE |
| R08 | A beat only shows BUY NOW as enabled when its producer has both a Stripe account id and active payouts. | done | lib/payouts.ts, app/api/beats/payment-status/route.ts, components/app/feed.tsx, lib/beats.ts, scripts/payouts.test.ts · id+PENDING disabled; null+ACTIVE payment-status false; only id+ACTIVE true |
| R09 | If Stripe does not recognise the producer's account, checkout responds with status 409 | done | app/api/checkout/route.ts, components/app/purchase-modal.tsx · fake acct id set ACTIVE: checkout returned 409 |
| R10 | the buyer reads that the producer is still finishing their payout setup. | done | app/api/checkout/route.ts, components/app/purchase-modal.tsx · UI showed "The producer is still finishing their payout setup — try again soon." |
| R11 | An artist whose email is not verified is told to verify it before they press "Pay with card". | done | components/app/feed.tsx, components/app/app-shell.tsx · feed shows "Verify your email to buy licenses."; BUY NOW goes to /verify-pending, no Pay button |
| R12 | From that message the artist can resend the verification email in one click. | broken | components/app/app-shell.tsx, app/api/auth/resend-verification/route.ts, lib/email.ts, scripts/check-email.ts · one click POSTs and gets 200 (dev path), but real send via check-email.ts failed: Resend "API key is not authorized to send emails from prod4me.com"; nothing delivered |
| R13 | The checkout endpoint still refuses a buyer whose email is not verified. | done | app/api/checkout/route.ts, lib/auth-guards.ts · 403 EMAIL_UNVERIFIED |
| R14 | A buyer can pay without entering a phone number, or a hint beside the payment form tells them which box to untick. | done | app/api/checkout/route.ts, components/app/purchase-modal.tsx · no phone input; paid with 4242, session complete/paid, phone null |
| R15 | In dark mode, the labels "Contact information", "Email", "Payment method" and "Total due" in Stripe's form have a contrast of at least 4.5:1. | done | components/app/purchase-modal.tsx · white on #0f0f0f = 19.2:1 for all four labels |
| R16 | In light mode, those same labels also have a contrast of at least 4.5:1. | done | components/app/purchase-modal.tsx · #30313d on #f5f5f5 = 11.8:1 for all four |
| R17 | A signed-in producer looking at another producer's beat in the feed reads that only artist accounts can buy licenses. | done | components/app/feed.tsx · as rec-producer-1, 20 views of P2 beats all showed the message, no BUY NOW |
| R18 | A signed-in producer sees that same message on the beat's own page | done | app/beats/[id]/page.tsx · message present on beat page |
| R19 | no link offering to buy. | done | app/beats/[id]/page.tsx · zero buy or offer links for a producer |
| R20 | A producer does not see that message on their own beats in the feed. | done | components/app/feed.tsx · rec-producer-1 on own G0K0 showed no message |
| R21 | The checkout endpoint still refuses producers. | done | app/api/checkout/route.ts · 403 "Only artists can purchase licenses" |
| R22 | Opening `/?open=beat&id=<beat id>` while signed in shows exactly that beat. | done | components/app/app-shell.tsx, lib/feed-deep-link.ts, scripts/deep-link.test.ts · fresh tab showed G0K0 in dev and prod |
| R23 | That link still shows the right beat when the normal feed finishes loading after the beat does. | done | components/app/app-shell.tsx, lib/feed-deep-link.ts, scripts/deep-link.test.ts · /api/feed delayed 4s: G0K0 shown after feed landed |
| R24 | That link still shows the right beat when the same browser tab already has a saved feed session. | partial | components/app/app-shell.tsx, lib/feed-deep-link.ts, scripts/deep-link.test.ts · prod build showed G0K0, but dev server showed the wrong beat (G5K4 instead of G0K0), repeatable |
| R25 | "Open in app to buy" on a beat's page leads a signed-in artist to that same beat. | partial | app/beats/[id]/page.tsx, components/app/app-shell.tsx · correct in fresh tab and in prod; after browsing the feed in the same tab, dev server showed G5K4 instead |
| R26 | The browser title of a beat's page contains "PROD4ME" once. | done | app/beats/[id]/page.tsx, app/layout.tsx · title "Rec Beat G0K0 · PROD4ME" |
| R27 | The page of a beat whose producer does not accept payments says so to guests and to signed-in artists. | done | app/beats/[id]/page.tsx, lib/payouts.ts · "This producer isn't accepting payments yet." for guest and artist |
| R28 | An address for a beat that does not exist returns a 404 page. | done | app/beats/[id]/page.tsx · /beats/doesnotexist123 returns 404 "Page not found · PROD4ME" |
| R29 | A signed-in user can go to the next and previous beat with visible buttons. | done | components/app/feed.tsx, components/app/app-shell.tsx · Next G5K4→G5K3, Previous back |
| R30 | Those buttons can be reached with Tab | done | components/app/feed.tsx · 22 Tabs reach Next |
| R31 | pressed with Enter or Space. | done | components/app/feed.tsx · Space and Enter both move the beat |
| R32 | The next button keeps working when the feed has to load more beats. | partial | components/app/app-shell.tsx, lib/recommendations/feed.ts, scripts/feed.test.ts · could not make the feed load more: /api/feed returned 0 beats with no cursor; Next walked 30 server-rendered beats then disabled; feed.test (12) "short page keeps cursor" fails |
| R33 | Scrolling with the mouse wheel still changes the beat. | done | components/app/feed.tsx, components/app/app-shell.tsx · wheel up G1K3→G1K4, wheel down back |
| R34 | A guest on `/explore` can use Previous and Next to go through all the beats | done | components/app/guest-explore.tsx, app/explore/page.tsx, lib/explore.ts · 1/30 through 30/30 then Next disabled; Previous back 29, 28, 27 |
| R35 | the counter shows the right position. | done | components/app/guest-explore.tsx, app/explore/page.tsx, lib/explore.ts · counter matched titles at every step |
| R36 | The price on a beat in the feed has a contrast of at least 4.5:1 against what is behind it, including on the brightest cover. | done | components/app/feed.tsx · white on black/75 over white ≈10.4:1 |
| R37 | The enabled Previous and Next buttons have a contrast of at least 4.5:1 on the brightest cover. | done | components/app/feed.tsx · white on black/90 over white 17.5:1 |
| R38 | The price link in the feed is at least 24 by 24 pixels. | done | components/app/feed.tsx · guest feed price link 66×24 |
| R39 | "Forgot password?", "Sign out", "Wrong email?", the "Search people" field and the Back button in signup are each at least 24 pixels high. | done | app/(auth)/login/page.tsx, app/(auth)/verify-pending/page.tsx, components/app/app-shell.tsx, app/(auth)/signup/page.tsx · heights 24, 36/24, 24, 24, 28 |
| R40 | At 320, 360 and 390 pixels wide, nothing in the `/explore` header overlaps. | done | components/app/guest-explore.tsx · no overlaps or overflow at 320/360/390 |
| R41 | At those widths, "Log in" and "Sign up" in that header each stay on one line. | done | components/app/guest-explore.tsx · one line box each, 36px high |
| R42 | "Log in" and "Sign up" stay visible on `/explore` while scrolling. | done | components/app/guest-explore.tsx · after scrolling both in view at top=12 |
| R43 | The banner says that no real money is charged. | done | components/app/test-mode-banner.tsx · "Test mode — no real money is charged. Purchases use Stripe test cards." |
| R44 | No screen says that payments are disabled. | done | components/app/test-mode-banner.tsx, components/app/purchase-modal.tsx · grep of app/components/lib found none; no screen visited showed it |
| R45 | The banner does not cover any field, button or navigation on a 320 by 568 screen, for guests or signed-in users. | done | components/app/test-mode-banner.tsx, app/layout.tsx · in-flow 52px, overlaps no control on /explore, /login, /signup, / at 320×568, guest and signed in |
| R46 | The button on step 2 says "Continue" until a role is chosen. | done | app/(auth)/signup/page.tsx · "Continue" with no role, "Create account" for Producer, "Continue" for Artist |
| R47 | A button says "Create account" only when pressing it creates the account. | partial | app/(auth)/signup/page.tsx, app/api/auth/register/route.ts · artist step-3 Create account got 201; the producer step-2 "Create account" was not pressed (only read in code) |
| R48 | If a total number of steps is shown, it never changes during signup. | done | app/(auth)/signup/page.tsx · only "Step 1/2/3 —" shown, never a total |
| R49 | No field changes position when a one-line message appears under Username, Phone or Email. | done | app/(auth)/signup/page.tsx · "username taken", "invalid phone", "email exists" moved nothing at 390 and 1280 |
| R50 | Outside production, an `@example.com` address is accepted. | done | lib/email-check.ts · dev, accounts created |
| R51 | A seeded beat plays in the feed. | partial | components/app/feed.tsx, scripts/seed-recommendations.ts · audio loaded (readyState 4, playing, no error) but headless Chrome's audio clock does not advance, so playback was not seen |
| R52 | A seeded beat shows a waveform without a failed request in the browser console. | done | components/app/waveform.tsx, components/app/feed.tsx, scripts/seed-recommendations.ts · bars rendered, no failed requests, no console errors |
| R53 | A beat whose audio file cannot be loaded says "Preview unavailable". | partial | components/app/feed.tsx, components/app/beat-preview-audio.tsx · feed and prod beat page show it; beat page in dev shows nothing (audio error 4, no message) |
| R54 | A guest who opens `/` arrives at `/explore`. | done | proxy.ts, app/page.tsx · 307 to /explore |
| R55 | A guest who opens `/studio` is sent to log in. | done | proxy.ts · 307 to /login?callbackUrl=…/studio |
| R56 | A guest who presses "Log in" on `/explore` returns to `/explore` after signing in. | done | components/app/guest-explore.tsx, app/(auth)/login/page.tsx · /login?callbackUrl=%2Fexplore, back to /explore after sign-in |
| R57 | A guest browsing and playing beats causes no request to `/api/events`. | done | components/app/guest-explore.tsx, components/app/feed.tsx · 0 /api/events requests across 30 beats as guest |
| R58 | Listening events from signed-in users are still recorded. | done | components/app/app-shell.tsx, app/api/events/route.ts · POST /api/events 200; DB has STREAM and SKIP rows for the artist |
| R59 | In a production build, `/explore`, `/login`, `/signup` and a beat's page show no Content Security Policy error in the browser console. | done | lib/csp.ts, proxy.ts, scripts/check-csp.ts · prod build: zero CSP console messages on all four pages, guest and signed in; check-csp.ts "CSP ok" |
