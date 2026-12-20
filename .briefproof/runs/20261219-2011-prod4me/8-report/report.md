# PROD4ME checked against the round 2 brief

**47 of 59 lines hold, 8 hold in part, 4 are not met.**

"prod*" means a production build run with dummy values for three missing variables and the startup check bypassed. The checker's full reply is in `7-acceptance/acceptance.md`.

## Not met

- **R22** Opening `/?open=beat&id=<beat id>` while signed in shows exactly that beat.
  - next dev: 7 of 7 fresh tabs ended on another beat. prod*: right 7 of 7 with 30 beats; with 90 beats, 8 of 10 opens showed the wrong beat, because the link only searches the 50 newest
- **R23** That link still shows the right beat when the normal feed finishes loading after the beat does.
  - dev, /api/feed delayed 3s, wrong beat 2 of 2. Prod* right 2 of 2 with 30 beats
- **R24** That link still shows the right beat when the same browser tab already has a saved feed session.
  - dev, wrong 3 of 3. Prod* right 3 of 3 with 30 beats
- **R25** "Open in app to buy" on a beat's page leads a signed-in artist to that same beat.
  - dev, G3K2 led to G3K0. Prod* right with 30 beats, wrong with 90 (G0K0 led to Bulk 60)

## Partly verified

- **R08** A beat only shows BUY NOW as enabled when its producer has both a Stripe account id and active payouts.
  - correct in a fresh tab. In prod*, after payouts were removed, a reload in the same tab still showed BUY NOW enabled, because the feed is restored from sessionStorage for up to 30 minutes
- **R12** From that message the artist can resend the verification email in one click.
  - one click on "Resend email" returned 200 and the server logged the email with its link. Email is off, so real delivery was not tried
- **R14** A buyer can pay without entering a phone number, or a hint beside the payment form tells them which box to untick.
  - no phone field; a 4242 payment succeeded in a 1400px-high window. In a 1280x900 window, choosing Card pushes Stripe's Pay button to y=1098. The modal does not scroll by wheel or Tab, so it cannot be clicked
- **R32** The next button keeps working when the feed has to load more beats.
  - page 2 loads, also when delayed 4s. Next then goes disabled at "Beat 18" for all 4 accounts tried, with beats still unseen (11 of 29 for the artist). A page shorter than 10 returns no cursor
- **R34** A guest on `/explore` can use Previous and Next to go through all the beats
  - 30 of 30 both ways in dev. With 90 beats (prod*) the list stops at 50
- **R49** No field changes position when a one-line message appears under Username, Phone or Email.
  - Username and Email: no movement. Phone: no message ever appears; setPhoneError is never called; entering "abc" shows nothing there. Space is reserved, but the case cannot be triggered
- **R53** A beat whose audio file cannot be loaded says "Preview unavailable".
  - shown in the signed-in feed and after Next on /explore. Never shown on the beat's own page. In dev, not shown on the first beat when /explore loads (3 of 3); prod* shows it
- **R59** In a production build, `/explore`, `/login`, `/signup` and a beat's page show no Content Security Policy error in the browser console.
  - all four pages: prod* only (startup exit bypassed, dummy values for 3 missing variables), console clean. The app sends no CSP header at all

## Holds

- **R01** A signed-in artist with a verified email can press BUY NOW on a beat whose producer has a real Stripe sandbox account, press "Pay with card", and see Stripe's payment form.
- **R02** On a freshly seeded database that artist and that producer exist without any manual database edit.
- **R03** The Stripe sandbox account id for the seeded producer is read from an environment variable
- **R04** does not appear in the source code.
- **R05** When that environment variable is not set, the seeded producer does not accept payments
- **R06** BUY NOW on their beats is disabled.
- **R07** Running the seed again never replaces or clears a real Stripe account id that is already in the database.
- **R09** If Stripe does not recognise the producer's account, checkout responds with status 409
- **R10** the buyer reads that the producer is still finishing their payout setup.
- **R11** An artist whose email is not verified is told to verify it before they press "Pay with card".
- **R13** The checkout endpoint still refuses a buyer whose email is not verified.
- **R15** In dark mode, the labels "Contact information", "Email", "Payment method" and "Total due" in Stripe's form have a contrast of at least 4.5:1.
- **R16** In light mode, those same labels also have a contrast of at least 4.5:1.
- **R17** A signed-in producer looking at another producer's beat in the feed reads that only artist accounts can buy licenses.
- **R18** A signed-in producer sees that same message on the beat's own page
- **R19** no link offering to buy.
- **R20** A producer does not see that message on their own beats in the feed.
- **R21** The checkout endpoint still refuses producers.
- **R26** The browser title of a beat's page contains "PROD4ME" once.
- **R27** The page of a beat whose producer does not accept payments says so to guests and to signed-in artists.
- **R28** An address for a beat that does not exist returns a 404 page.
- **R29** A signed-in user can go to the next and previous beat with visible buttons.
- **R30** Those buttons can be reached with Tab
- **R31** pressed with Enter or Space.
- **R33** Scrolling with the mouse wheel still changes the beat.
- **R35** the counter shows the right position.
- **R36** The price on a beat in the feed has a contrast of at least 4.5:1 against what is behind it, including on the brightest cover.
- **R37** The enabled Previous and Next buttons have a contrast of at least 4.5:1 on the brightest cover.
- **R38** The price link in the feed is at least 24 by 24 pixels.
- **R39** "Forgot password?", "Sign out", "Wrong email?", the "Search people" field and the Back button in signup are each at least 24 pixels high.
- **R40** At 320, 360 and 390 pixels wide, nothing in the `/explore` header overlaps.
- **R41** At those widths, "Log in" and "Sign up" in that header each stay on one line.
- **R42** "Log in" and "Sign up" stay visible on `/explore` while scrolling.
- **R43** The banner says that no real money is charged.
- **R44** No screen says that payments are disabled.
- **R45** The banner does not cover any field, button or navigation on a 320 by 568 screen, for guests or signed-in users.
- **R46** The button on step 2 says "Continue" until a role is chosen.
- **R47** A button says "Create account" only when pressing it creates the account.
- **R48** If a total number of steps is shown, it never changes during signup.
- **R50** Outside production, an `@example.com` address is accepted.
- **R51** A seeded beat plays in the feed.
- **R52** A seeded beat shows a waveform without a failed request in the browser console.
- **R54** A guest who opens `/` arrives at `/explore`.
- **R55** A guest who opens `/studio` is sent to log in.
- **R56** A guest who presses "Log in" on `/explore` returns to `/explore` after signing in.
- **R57** A guest browsing and playing beats causes no request to `/api/events`.
- **R58** Listening events from signed-in users are still recorded.

## Running the project

- It installs, migrates, seeds, runs in development and builds.
- `next start` exits unless AUTH_TRUST_HOST, RESEND_API_KEY, STRIPE_CONNECT_WEBHOOK_SECRET and STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET are set. The README does not say so. RESEND_API_KEY was empty on purpose for this check.
- All 11 test suites pass once `.env.local` is loaded. With `.env` alone, as the README shows, `feed.test.ts` and `rec.test.ts` fail.
- The README uses database port 5432, but the Docker database is on 5433.
- The README says `pnpm seed` creates beats and a `producer@test.com` account. It creates neither; beats come from `scripts/seed-recommendations.ts`.
- The README does not mention STRIPE_SANDBOX_ACCOUNT_ID, and still says seeded beats have no audio.

`/briefproof:change <what to fix>` works here now and will verify the fix and everything that already holds.
