# Spec delta: change request on prod4me

Base: `.briefproof/runs/20261219-2011-prod4me` was a check run, so it has no
`4-spec/spec.md`. Its brief (`1-brief/brief.md`) and the recheck reply
(`7-acceptance/recheck-20261220-1717.md`) are the baseline. This delta adds four
sections. Each one replaces the current behaviour of the code it names. Nothing
else changes.

Change request, verbatim: "fix R12 email send, R24/R25 dev deep link, R32 feed
paging, R53 beat-page preview message". The R numbers refer to the base brief's lines:

- R12: "From that message the artist can resend the verification email in one click."
- R24: "That link still shows the right beat when the same browser tab already has a saved feed session."
- R25: "\"Open in app to buy\" on a beat's page leads a signed-in artist to that same beat."
- R32: "The next button keeps working when the feed has to load more beats."
- R53: "A beat whose audio file cannot be loaded says \"Preview unavailable\"."

Owner decisions (briefing, 2026-12-20): for R12, the owner verifies a sending
domain in Resend themselves (DNS work, not code). The code also falls back to
Resend's own sender outside production.

---

## 1. Email send (R12): replaces the send path in `lib/email.ts`

Observed: with the real key, `scripts/check-email.ts` failed with Resend's
"API key is not authorized to send emails from prod4me.com". `EMAIL_FROM` in
`.env.local` uses a domain that is not verified in the Resend account, so nothing
was delivered to `delivered@resend.dev`. Two tests in `scripts/email-provider.test.ts`
also fail ("EMAIL_FROM is only checked when RESEND_BASE_URL is set": argument
undefined; "sendEmail goes through FreeResend when RESEND_BASE_URL is set":
deep-equal mismatch).

New behaviour:

- **Fallback outside production.** When `NODE_ENV !== 'production'` and the Resend
  API rejects a send because the sender domain is not verified or not authorised,
  `sendEmail()` retries the same message once, with `from` set to
  `DEFAULT_EMAIL_FROM` (`PROD4ME <onboarding@resend.dev>`). It logs one line naming
  both senders (never the key). Known messages include "not authorized to send
  emails from", "domain is not verified" and "You can only send testing emails".
  Match them through the error's `name`/`statusCode` where the `resend` package
  exposes them; read `node_modules/resend` to confirm the shape.
- **The fallback's limits.** `onboarding@resend.dev` can only send to the Resend
  account owner's address and to Resend test addresses (`*@resend.dev`). If the
  retry is also rejected, `sendEmail()` throws the original error plus the
  fallback error, in words a developer understands.
- **Production.** No fallback. A sender rejection throws a clear error that names
  `EMAIL_FROM` and says the domain must be verified in Resend. The resend route
  keeps returning 500 in production when the send fails.
- **No change when the sender works.** A verified `EMAIL_FROM` is used as it is.
  The fallback only runs after a rejection.
- **FreeResend** (`RESEND_BASE_URL` set) is untouched by the fallback.
- **`scripts/check-email.ts`** keeps its contract: it exits 0 only when Resend's
  record of the message says `last_event === "delivered"`. It prints which sender
  was used, and whether the fallback was used.
- **Tests.** `scripts/email-provider.test.ts` passes in full. The two failing tests
  are fixed: either the code or the test is wrong, so find out which and say why.
  New tests cover: a rejection triggers the fallback outside production; no
  fallback in production; no retry when the first send works; FreeResend is never
  retried. Use stubs, not the network.
- **README.** It says that `EMAIL_FROM` must use a domain verified in Resend, and
  what the dev fallback does and does not cover.

Acceptance: with the real key in `.env.local` and the owner's current unverified
`EMAIL_FROM`, `node --env-file=.env --env-file=.env.local scripts/check-email.ts`
ends with `Delivered: last_event=delivered`. In the app outside production,
pressing "Resend email" as an artist whose address is `delivered@resend.dev`
makes one POST, which returns 200 and sends a real email.

## 2. Deep link with a saved feed session in dev (R24, R25): replaces the mount sequence in `components/app/app-shell.tsx`

Observed: in the dev server only, opening `/?open=beat&id=G0K0` in a tab that
already has a saved feed session showed another beat (G5K4), and the checker could
repeat it. "Open in app to buy" after browsing in the same tab fails the same way.
The production build is correct. The difference is React Strict Mode in dev, which
runs mount effects twice: mount, cleanup, mount.

Likely cause (to confirm with a reproduction before fixing): on the first pass,
the persist effect (`sessionStorage.setItem`, about line 656) writes the initial,
unrestored state over the saved session. Then the restore effect's second run
(about line 597) reads that overwritten session, or re-applies the restored index
after the deep link was placed. Either way, the opened beat is replaced.

New behaviour:

- Mount is idempotent under a double effect run. Restoring the session runs its
  side effects once per mount of the shell (guard it with a ref). Persisting does
  not write anything until restore or the first load has settled
  (`feedInitialized`).
- A `?open=beat&id=…` link, once applied, wins over any later restore or initial
  load of the same mount. Nothing that runs after it may reset the index or
  replace the beat list so that the opened beat is no longer current.
- Behaviour without a deep link stays the same: a saved session younger than
  30 minutes still restores its beats, index, cursor and tag.
- **Tests.** `scripts/deep-link.test.ts` gains cases that reproduce the
  double-run order (restore, persist, restore again, then deep link; and deep
  link, then a late restore) and fail on the current code. The ordering logic is
  pulled out of the component into `lib/feed-deep-link.ts` where a node test can
  reach it.

Acceptance, on the dev server (`pnpm dev`, Strict Mode on) and on a production
build:
- Browse a few beats as an artist, then open `/?open=beat&id=<another beat>` in
  the same tab. That beat is shown.
- Browse, open a beat's page, then press "Open in app to buy". The same beat is
  shown.
- Repeat each three times.

## 3. Feed paging (R32): replaces the empty-page return in `lib/recommendations/feed.ts` and makes test 12 deterministic

Observed: `/api/feed` returned 0 beats and no cursor for the seeded artist, so the
client could only walk the 30 server-rendered beats. `scripts/feed.test.ts` test
(12) "short page keeps cursor while eligible beats remain" fails with "expected
short page, got 10".

Known defect: in `getFeedPage`, `if (pageIds.length === 0) return { beats: [],
nextCursor: null … }` (about line 590) returns before the fallback tier (about
line 607), which exists so that "a feed must not go blank while unowned, unsold
beats exist". The fallback is therefore unreachable when ranking and explore
produce no ids.

New behaviour:

- When ranking and explore produce no ids, the fallback tier runs, as its comment
  intends. It also returns a `nextCursor` while more fallback beats remain, so
  Next keeps working past one page. Fallback pages exclude ids already delivered
  in the cursor, so no beat repeats within a session.
- Find out, with the seeded data, why the artist got an empty page (for example,
  the 7-day engagement exclusion after the checker's browsing). Make sure a
  signed-in artist on a freshly seeded database gets at least two pages through
  Next.
- When the eligible pool is truly empty (every beat is the user's own or sold),
  the result stays `{ beats: [], nextCursor: null }` and the client keeps its
  current behaviour.
- **Test 12 deterministic.** It must not depend on other beats in the shared
  database. Restrict it to its own fixture (for example a tag-scoped feed, or a
  stubbed explore), so that "short page" really happens, then assert the cursor and
  full coverage as now.
- A new test covers the empty-ranked case: the fallback runs and pages with a
  cursor and no repeats.
- `scripts/feed.test.ts` passes in full, with 0 failures, on a freshly seeded
  database.

Acceptance: on a freshly seeded database, signed in as the seeded artist, pressing
Next goes past the first page: a second `/api/feed?cursor=` request returns beats,
and Next stays enabled until every eligible beat has been shown. Also true with
`/api/feed` delayed 4 s.

## 4. "Preview unavailable" on the beat page (R53): replaces the error detection in `components/app/beat-preview-audio.tsx`

Observed: on `/beats/[id]` in dev, a beat whose audio fails (media error 4) shows
no message. The production build does. Cause: the `<audio>` element is
server-rendered with its `src`, so the browser can fail to load it before React
hydrates and attaches `onError`. The error event is then missed. Prod hydrates
sooner, so it usually catches it.

New behaviour:

- After mount, the component checks the element itself, through a ref: if
  `audio.error` is set, or `networkState === HTMLMediaElement.NETWORK_NO_SOURCE`,
  it shows "Preview unavailable". `onError` and `onCanPlay` stay as they are.
- The message shows in dev and in production, with the same text and role
  (`role="status"`).
- A playable beat never shows the message.

Acceptance: on both the dev server and a production build, a beat whose
`audioUrl` returns 404 shows "Preview unavailable" on its own page within
2 seconds of load, and a seeded playable beat does not.

---

## Not changed

Every base requirement other than R12, R24, R25, R32 and R53 must still hold
(regression list: `1-brief/base-requirements.md`).
