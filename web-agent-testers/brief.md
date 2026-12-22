# PROD4ME — what must be true after the round 2 fixes

PROD4ME is a marketplace where producers list beats and artists buy licenses for them.
Payments use Stripe in test mode. A "guest" is a visitor who is not signed in.

## Buying a beat

- A signed-in artist with a verified email can press BUY NOW on a beat whose producer has a real Stripe sandbox account, press "Pay with card", and see Stripe's payment form.
- On a freshly seeded database that artist and that producer exist without any manual database edit.
- The Stripe sandbox account id for the seeded producer is read from an environment variable and does not appear in the source code.
- When that environment variable is not set, the seeded producer does not accept payments and BUY NOW on their beats is disabled.
- Running the seed again never replaces or clears a real Stripe account id that is already in the database.
- A beat only shows BUY NOW as enabled when its producer has both a Stripe account id and active payouts.
- If Stripe does not recognise the producer's account, checkout responds with status 409 and the buyer reads that the producer is still finishing their payout setup.
- An artist whose email is not verified is told to verify it before they press "Pay with card".
- From that message the artist can resend the verification email in one click.
- The checkout endpoint still refuses a buyer whose email is not verified.
- A buyer can pay without entering a phone number, or a hint beside the payment form tells them which box to untick.
- In dark mode, the labels "Contact information", "Email", "Payment method" and "Total due" in Stripe's form have a contrast of at least 4.5:1.
- In light mode, those same labels also have a contrast of at least 4.5:1.

## Producers looking at beats

- A signed-in producer looking at another producer's beat in the feed reads that only artist accounts can buy licenses.
- A signed-in producer sees that same message on the beat's own page, and no link offering to buy.
- A producer does not see that message on their own beats in the feed.
- The checkout endpoint still refuses producers.

## Beat pages and links

- Opening `/?open=beat&id=<beat id>` while signed in shows exactly that beat.
- That link still shows the right beat when the normal feed finishes loading after the beat does.
- That link still shows the right beat when the same browser tab already has a saved feed session.
- "Open in app to buy" on a beat's page leads a signed-in artist to that same beat.
- The browser title of a beat's page contains "PROD4ME" once.
- The page of a beat whose producer does not accept payments says so to guests and to signed-in artists.
- An address for a beat that does not exist returns a 404 page.

## Moving through the feed

- A signed-in user can go to the next and previous beat with visible buttons.
- Those buttons can be reached with Tab and pressed with Enter or Space.
- The next button keeps working when the feed has to load more beats.
- Scrolling with the mouse wheel still changes the beat.
- A guest on `/explore` can use Previous and Next to go through all the beats, and the counter shows the right position.

## Reading and tapping

- The price on a beat in the feed has a contrast of at least 4.5:1 against what is behind it, including on the brightest cover.
- The enabled Previous and Next buttons have a contrast of at least 4.5:1 on the brightest cover.
- The price link in the feed is at least 24 by 24 pixels.
- "Forgot password?", "Sign out", "Wrong email?", the "Search people" field and the Back button in signup are each at least 24 pixels high.
- At 320, 360 and 390 pixels wide, nothing in the `/explore` header overlaps.
- At those widths, "Log in" and "Sign up" in that header each stay on one line.
- "Log in" and "Sign up" stay visible on `/explore` while scrolling.

## Test-mode banner

- The banner says that no real money is charged.
- No screen says that payments are disabled.
- The banner does not cover any field, button or navigation on a 320 by 568 screen, for guests or signed-in users.

## Signing up

- The button on step 2 says "Continue" until a role is chosen.
- A button says "Create account" only when pressing it creates the account.
- If a total number of steps is shown, it never changes during signup.
- No field changes position when a one-line message appears under Username, Phone or Email.
- Outside production, an `@example.com` address is accepted.

## Sound

- A seeded beat plays in the feed.
- A seeded beat shows a waveform without a failed request in the browser console.
- A beat whose audio file cannot be loaded says "Preview unavailable".

## Guests and errors

- A guest who opens `/` arrives at `/explore`.
- A guest who opens `/studio` is sent to log in.
- A guest who presses "Log in" on `/explore` returns to `/explore` after signing in.
- A guest browsing and playing beats causes no request to `/api/events`.
- Listening events from signed-in users are still recorded.
- In a production build, `/explore`, `/login`, `/signup` and a beat's page show no Content Security Policy error in the browser console.

## The For You feed

### Signals

- Moving past a beat in under 3 seconds records one SKIP and no STREAM.
- Staying on a beat 3 seconds or more records exactly one STREAM for that view.
- Hearing half a beat records one PLAY_50, and hearing it to the end records one PLAY_COMPLETE, once per view.
- Letting a beat loop a second time records nothing new today. (Expected gap: confirm it.)
- Like, save, share, comment, follow and tag tap each record exactly one event.
- A producer viewing their own beat records nothing. A guest records nothing and sees no errors.

### First page for a new user

- A new artist who picked trap at signup sees at least 6 trap beats among the first 10.

### Adapting within a session

- An artist completes 3 drill beats and skips 3 non-drill beats. The next page has more drill beats than the page before.
- Measure how many beats it takes before the feed reflects this, and whether the next page loaded before the taste vector finished updating.
- Skipped beats do not come back within the session or 7 days.
- No beat appears twice across 5 pages in one session.
- No producer has more than 2 beats on a page while other producers' beats are available.

### Feed basics

- Tapping a tag shows only beats with that tag.
- Refresh gives a different first page that still matches the user's taste.
- The Following tab is newest first, from followed producers only.
- The feed is never blank while eligible beats exist.
- Scrolling to the next page never waits more than 1 second on localhost.

## Profile customization and profile features

### Editing your own profile

- The Profile view has an Edit Profile button for the signed-in owner, and no Follow or Message button on the owner's own profile.
- Edit Profile opens with the saved bio, theme, avatar and banner already shown.
- Saving a bio works for empty, short, multiline, emoji/unicode and exact 500-character text. A 501-character bio is rejected with a clear message and the old bio is not replaced.
- A bio containing HTML or script text is displayed as plain text, never executed.
- An avatar can be chosen from a PNG, JPEG or WebP file, cropped 1:1 (zoom/drag), previewed, saved, and remains after reload and on the public profile.
- Choosing a banner opens a 3:1 crop, previews live, saves, and remains after reload and on the public profile.
- Replacing an avatar or banner updates the profile everywhere; the previous image stops being referenced.
- A non-image file or a failed upload shows a clear error and leaves the saved profile unchanged.
- All four preset themes (acid, cyan, coral, blue) can be selected, previewed, saved and survive reload.
- Custom accent, background and text colors can be selected, previewed, saved and survive reload.
- Cancel, X and Escape (where supported) close Edit Profile without changing the saved profile.
- Save changes shows a busy state and cannot be submitted twice; a failed save shows an error and keeps the modal open.
- Reset to Default visibly resets the draft fields the control is meant to reset; no field changes unexpectedly.
- The edit modal is usable on mobile widths 320, 360 and 390 px without horizontal scrolling or unreachable buttons.

### Username and identity

- Settings lets the signed-in user change username to a valid unused name; the new name appears on the profile.
- Invalid usernames and usernames already taken are rejected with a clear message.
- After a rename, the new `/?user=<username>` profile opens; the old username no longer serves that profile.

### Viewing profiles

- Opening `/?user=<username>` directly, after reload, opens that user's public profile.
- The public profile shows the user's name, bio, avatar, banner, role-appropriate layout and Beats/Playlists tabs (or artist layout).
- Leaving a viewed profile with the Back button, sidebar/nav or browser Back does not leave the old profile stuck on screen.
- Opening a non-existent username shows a clear not-found state, not a blank screen or crash.
- A producer profile with beats shows Beats and Playlists tabs; an empty producer shows clear empty states.
- Switching tabs and expanding a playlist works on desktop and mobile.

### Follow, lists and messages

- Follow toggles to Following and back; the follower count changes and persists after reload.
- Followers and Following lists load the right people, show Load more when there are more than 30, open a person's profile from a row, and close cleanly.
- An empty Followers or Following list shows a clear empty message.
- Message on a viewed profile opens a conversation with that person (no real person is contacted).
- A profile's own block/unblock control, if present, is usable; if blocking is only an API feature, report the missing UI surface.

### Accessibility and resilience

- Keyboard-only users can reach and operate Edit Profile, bio, theme controls, crop dialog buttons and Save/Cancel with visible focus.
- Controls have accessible names; targets are at least 24 by 24 px; text contrast is at least 4.5:1 in the person's light/dark mode.
- With reduced motion enabled, profile dialogs and previews do not move on their own.
- At 200% zoom, profile and edit modal content is not cut off, overlapping or scrolling sideways.
- No uncaught page error or console error appears while using profile features.
- A signed-in user cannot save changes to another user's profile, use another user's upload key, or read another user's private profile fields.

## Notes for whoever checks this

These are instructions for the check, not requirements of the project.

- Do not use the database in the project's `.env`. It is the owner's working database. Create an empty one called `prod4me_check` on the same server (`localhost:5433`, user and password `postgres`). Put its address in the `DATABASE_URL` environment variable for every command, including migrations, seeds and the app. Confirm which database is in use before you seed. Drop only `prod4me_check` when you finish.
- Set `RESEND_API_KEY` to an empty value for every command, so no real email is sent. The one exception is the resend-verification line: for that test only, you may use the real key from `.env.local`, and only to send to Resend's test address `delivered@resend.dev`, which accepts mail without reaching a person. Do it by giving one artist in `prod4me_check` that email address, signing in as them, and pressing the resend button; or with `scripts/check-email.ts` if the project has it. Confirm delivery through Resend's own record of that message, not just a 200 response. Never send to any other address, and blank the key again straight after.
- Use port 3100. The owner's own server may be running on port 3000; do not stop it.
- Stripe may only be used with a key that starts with `sk_test_` or `rk_test_`. If the key is anything else, do not call Stripe. Use the test card 4242 4242 4242 4242. Do not create or change Stripe accounts.
- Do not delete or change files in the storage buckets. If a seed script uploads its fixed sample audio, that is allowed.
- Never print keys, passwords or tokens in the report.
- Migrations run with `pnpm exec prisma migrate deploy`. Demo data comes from `pnpm seed` and from `node --env-file=.env scripts/seed-recommendations.ts`. Seeded accounts use the password `password123`; the artist is `artist@test.com`.
- The seed script or its documentation names the environment variable for the Stripe sandbox account. If no value is set for it, report the lines that need it as not tried.
- To test an unverified artist, sign up with a made-up `@example.com` address.
