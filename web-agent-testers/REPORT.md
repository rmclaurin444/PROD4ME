# Web-agent test report — Inbox + Producer Dashboard

Site: `http://localhost:3100` (local dev) — 23 December 2026  
Personas: **nadia** (Desktop Chrome, en-GB, producer), **ines** (Desktop Firefox, es-ES, producer), **amelie** (Pixel 7, Chromium dark, fr-FR, producer), **arjun** (Galaxy S24, Chromium high contrast, producer), **paul** (Desktop Safari/WebKit, dark, keyboard only, artist), **tom** (iPhone SE, WebKit, artist).

Scope: producer Dashboard (payouts card/onboarding start, stats, Offers inbox, My Beats pricing/delete, playlist editor, workspace toggle), producer/artist Inbox (Notifications + Messages), artist Offers, share-a-beat into a message. No payments made; Stripe onboarding stopped before personal data.

Fixtures: `diagnostics/inbox-dashboard-setup.mjs` seeds local-only offers, notifications, conversations, payouts, pricing, playlists. `diagnostics/inbox-dashboard-verify.mjs` = 25/25 post-fix checks.

## Problems (most serious first)

1. **Sold-exclusive beat could be deleted instead of refused** — seen by nadia, ines, arjun. Delete + confirm removed a beat labelled `Exclusive: sold` (`My Beats · 5 → 4`). Fixed: server now refuses when `exclusiveSold` is true as well as license/payment rows. Post-fix verify: PASS.
2. **Follow notification opened the Dashboard / own Offers instead of the follower profile** — nadia, tom, paul. Fixed: `profile` notification actions call `openProfile(username)`. Post-fix verify: PASS.
3. **Payout notification landed at stale scroll position (Offers/My Beats), not Payouts** — nadia, ines, paul. Fixed: `#payouts-card` target + scroll effect on producer panel changes. Post-fix verify: PASS.
4. **Offer notifications opened wrong Offers tab** — ines, paul. Paid landed on Waiting; declined/expired landed on Waiting; direct license opened empty Offers. Fixed: notifications carry offers filter (`waiting` / `completed` / `closed`) and OffersInbox accepts controlled filter; direct license opens its beat. Post-fix verify: paid → Completed PASS; filter routing covered by code + trace.
5. **Counter validation contradicted itself and failed silently** — nadia, arjun, ines. Under-$5 showed `Minimum $0.50` then `Counters must be at least $5`; values above listing showed misleading earnings preview, server 400 had no visible message. Fixed: one consistent minimum, max-listing validation, inline error, earnings hidden when invalid. Post-fix verify: PASS.
6. **Accepted counter displayed the old offer as the bold price** — tom, paul. AWAITING_PAYMENT showed `$50` bold and `Agreed at $75` small. Fixed: AWAITING_PAYMENT/PAID headline and earnings preview use agreed amount. Post-fix verify: PASS.
7. **Message composer hidden under fixed bottom nav / new conversation had no composer** — tom, arjun. Required scrolling before input existed. Fixed: Inbox is a fixed-height flex column, messages scroll internally, composer stays above mobile nav; compact mobile header. Post-fix verify on iPhone SE: composer bottom 483, nav top 507 — PASS.
8. **Delete conversation deleted immediately with no confirm and lost focus** — all six. Fixed: confirm panel, focus trap/Escape, focus back to options on cancel and to list after delete. Post-fix verify: PASS.
9. **Blocked conversation had no Unblock** — ines. Fixed: API returns `blockedByMe`, menu offers Unblock, composer returns. Post-fix verify: PASS.
10. **Search fields were placeholder-only; focus lost on thread/new message/confirm** — amelie, arjun, paul, ines, tom. Fixed: `aria-label`, autofocus new-message search, focus Back on thread open, focus list on back/delete, Cancel button on new-message search. Post-fix verify: PASS.
11. **Selected Messages tab hid its unread count as a black dot** — ines, arjun. Fixed: explicit foreground text color on badge. Post-fix verify: PASS.
12. **Playlist editor controls too small and Delete cut off** — amelie, arjun, ines, nadia. Fixed: 36px Close, 32px move/remove buttons, sticky visible Delete footer, modal max-height above mobile nav, dialog focus trap/Escape. Post-fix verify: 36×36, 32×32, Delete visible, Escape closes — PASS.
13. **My Beats cards collapsed on 412px mobile** — amelie. Fixed: stacked mobile layout / row from `sm`. Post-fix verify: text column 346px — PASS.
14. **Guest `/explore` “Send in a message” did nothing** — paul. Fixed: menu item hidden without handler; guest explore routes to sign-up. Code fix only.
15. **Back from Stripe payout onboarding returned to Discover** — amelie, ines. Fixed: replace history entry with `/?view=dashboard` before external Stripe redirects. Code fix only; Stripe external round trip not automated.
16. **Payout gate blocks paid prices only at Save** — arjun, ines. Existing product rule kept; server message is shown. Not changed.
17. **Browser Back from beat/profile loses open conversation** — ines, paul. Deferred: needs URL-backed inbox/thread state.
18. **Playlist section buried ~2,700px down; editor lacks add-beat/cover** — arjun, amelie. Deferred product/UX enhancement.
19. **Price editor fixture $2500 vs max $600** — amelie. Test data artefact; local setup normalised prices to $25/$40/etc. Not an app defect in the seeded state.
20. **Looking someone up showed their real name prominently instead of their chosen username** — user report. Header search and follower/following rows led with the real name and buried `@username`; new-message search now uses the same username-first layout. Fixed across header search, follower lists and new-message search (`@username` bold, real name secondary, username-based avatar initials).

## What worked well

Sign in, Dashboard/Inbox workspace toggle, stats, payout card display and Stripe handoff, offers filters, valid accept/counter/decline flows, message send (Enter + button + Shift+Enter), unread counts/polling, shared-beat card, block confirmation, playlist rename/reorder, owner-only pricing and FREE save, and sold/licensed delete protection all functioned. Accessibility basics (labels, focus order, dark contrast) mostly held up after fixes.

## Tests saved this round

Plain Playwright specs in `web-agent-testers/tests/`, traces in `web-agent-testers/traces/`:

- **nadia:** `nadia-dashboard-overview`, `nadia-offers-respond`, `nadia-my-beats-playlists`, `nadia-inbox-notifications`, `nadia-inbox-messages` (plus `nadia-sign-in`)
- **ines:** `ines-ines-producer-dashboard-offers`, `ines-ines-producer-notifications`, `ines-ines-producer-messages`, `ines-ines-producer-beats-playlists` (plus `ines-ines-producer-signin`)
- **amelie:** `amelie-producer-dashboard`, `amelie-beat-pricing-delete`, `amelie-playlist-edit`, `amelie-inbox-messages`, `amelie-share-beat-message`
- **arjun:** `arjun-dashboard-pricing-delete`, `arjun-dashboard-offers`, `arjun-dashboard-playlist-edit`, `arjun-inbox-notifications`, `arjun-inbox-messages`, `arjun-payouts-stripe-redirect`, `arjun-share-beat-message` (plus `arjun-sign-in`)
- **paul:** `paul-inbox-to-offers-states`, `paul-messages-thread-block-cancel`, `paul-messages-new-message-search` (plus `paul-sign-in`)
- **tom:** `tom-inbox-offers`, `tom-messages`, `tom-share-beat`, `tom-follow-notification` (plus `tom-sign-in`)

Post-fix targeted verification: `node --env-file=.env --env-file=web-agent-testers/accounts.env web-agent-testers/diagnostics/inbox-dashboard-verify.mjs` → **25/25 passed**. Full report and plan: `web-agent-testers/INBOX-DASHBOARD-BUGFIX-PLAN.md`.
