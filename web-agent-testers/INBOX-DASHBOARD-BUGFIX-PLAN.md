# Inbox + Producer Dashboard Bugfix Plan

Round date: 23 December 2026  
Scope: Producer Dashboard, producer/artist Inbox (Notifications + Messages), artist Offers, and the related share-to-message entry point.  
Test site: local dev `http://localhost:3100` with local Postgres + local MinIO; Stripe test keys; no production storage, email, or payments touched.

## Test deployment

Six web-agent tester personas ran in parallel:

- `nadia` — Desktop Chrome, en-GB, producer (`profile_nadia`)
- `ines` — Desktop Firefox, es-ES, producer (`profile_ines`)
- `amelie` — Pixel 7, Chromium dark, fr-FR, producer (`profile_amelie`)
- `arjun` — Galaxy S24, Chromium, en-IN, increased contrast, producer (`profile_arjun`)
- `paul` — Desktop Safari/WebKit, dark, keyboard only, artist (`profile_paul`)
- `tom` — iPhone SE, WebKit, en-GB, artist (`profile_tom`)

Setup script: `web-agent-testers/diagnostics/inbox-dashboard-setup.mjs` resets local-only seeded offers, notifications, conversations, payouts, playlists and pricing. It refuses any non-local database.

## Confirmed bugs and implementation plan

| # | Problem | Seen by | Fix plan |
|---|---|---|---|
| 1 | Sold-exclusive beat deleted instead of refused | nadia, ines, arjun | `DELETE /api/beats/[id]` must also refuse when `exclusiveSold` is true, alongside license/payment rows. |
| 2 | Follow notification opened Dashboard / own Offers instead of follower profile | nadia, tom, paul | Route `profile` notification actions through `openProfile(username)`; keep unread state per row until clicked. |
| 3 | Payout notification landed at old scroll position / wrong part of Dashboard | nadia, ines, paul | Add `#payouts-card` target, scroll to it from `dashboard` notifications, and re-run scroll effect when producer panel changes. |
| 4 | Paid / declined / expired offer notifications opened wrong Offers tab; direct-license notification landed on empty Offers | ines, paul | Add `filter` to offer notification actions, make OffersInbox filter controlled, expose filter state through Dashboard/ArtistProfile; route direct-license notifications to the beat. |
| 5 | Counter validation showed conflicting `$0.50` / `$5`, over-listing counters sent 400 with no visible error and still showed earnings; accepted counters displayed old headline amount | nadia, arjun, tom, paul | One `max(MIN_PURCHASE_CENTS, minPaidPriceCents)` minimum, listing-price max validation, inline server error, hide earnings when invalid, and use agreed/counter amount as AWAITING_PAYMENT/PAID headline + earnings preview. |
| 6 | Message composer hidden under fixed bottom nav; new empty conversation showed no composer | tom, arjun | Make Inbox a fixed-height flex column (`h-dvh`), scroll only the list/thread messages, keep composer inside remaining height above nav; compact mobile header padding. |
| 7 | Delete conversation had no confirmation and dropped focus | all six | Add a confirm panel (like Block), focus trap/Escape handling, focus restore to options on cancel, and focus list after Back/Delete. |
| 8 | Blocked conversation had no Unblock path | ines | Return `blockedByMe` from conversation messages API; show Unblock in options when the current user blocked the other person; DELETE `/api/blocks/[id]`, restore composer. |
| 9 | New-message/search fields had placeholder only; focus lost opening threads/new message | all/most, paul | Add `aria-label`, autofocus search input, focus Back in thread on open, focus list on back/delete, cancel button on new-message search. |
| 10 | Selected Messages tab hid its unread count as a black dot | ines, arjun | Give tab badges explicit `text-foreground` on `bg-surface`. |
| 11 | Playlist modal: 20px Close, 13px reorder arrows, Delete hidden below modal/nav; no focus trap | amelie, arjun, ines, nadia | 36px Close, 32px move/remove buttons, sticky visible footer for Delete, max-height scroll area above mobile nav, `useDialogFocus` for Escape/focus restoration. |
| 12 | My Beats mobile cards collapsed text to one word per line | amelie | Stack card info above actions on small screens, row layout only from `sm:`. |
| 13 | Guest `/explore` “Send in a message” did nothing | paul | Hide the menu item when no handler exists; route guest explore action to sign-up. |
| 14 | Browser Back from Stripe payout onboarding returned to Discover | amelie, ines | Replace current history entry with `/?view=dashboard` before external Stripe redirects so Back reloads the dashboard deep link. |
| 15 | Payout requirement blocked paid prices only on save | arjun, ines | Keep payout gate (product rule); existing server message remains the source of truth. UX hint can follow later. |
| 16 | Browser Back from beat/profile loses open conversation; no URL state for inbox panel/thread | ines, paul | Deferred: requires URL-backed inbox/thread state and history handling beyond this bugfix round. |
| 17 | Playlist section far down dashboard; editor lacks add-beat/cover controls | arjun, amelie | Deferred UX/product enhancement, not a broken control. |
| 18 | Looking someone up showed their real name prominently instead of the chosen username | user report | Header search, follower/following rows and new-message search results now lead with `@username`; real name is secondary and truncates cleanly. Avatar fallback initials use username on lookup surfaces. |

## Verification

`web-agent-testers/diagnostics/inbox-dashboard-verify.mjs` (local only) covers the fixed behaviors:

- 25/25 checks passed across producer desktop, Pixel 7 dark, and iPhone SE WebKit.
- `pnpm exec tsc --noEmit` passed.
- `pnpm test` passed (61 tests).
- `pnpm build` passed (exit 0).
- Header search / follower rows / new-message search now show `@username` first; verification check added.
- ESLint on changed files: 0 errors (existing `offers-inbox.tsx` / `thread.tsx` React hook warnings).
