# PROD4ME — Feed redesign QA (scroll-snap, mobile layout, avatar fix)

Site: `http://localhost:3100` (local dev) · 23 Dec 2026 · four personas across WebKit/Chromium:

| persona | engine / device |
|---|---|
| `tom` | WebKit / iPhone SE (320 × 568) |
| `amelie` | Chromium / Pixel 7 (412 × 839) |
| `arjun` | Chromium / Galaxy S24 (360 × 780, high contrast) |
| `nadia` | Chromium / Desktop (1440 × 900) |

Previous profile/feed report archived as `REPORT-round3.md`.

## Problems found by testers (merged, most serious first)

1. **Follow "+" badge on the producer avatar was 20 × 20 px, under the 24 × 24 minimum** — seen by tom, amelie, arjun, nadia; only accessibility target flagged on every feed screen (`tom/075.png`, `amelie/168.png`, `arjun/126.png`, `nadia/158.png`).
   - **Fixed after testers:** badge is now 24 × 24 px with a 14 px icon. Re-measured 24 × 24; no small-target flags.

2. **Mute button was blocked by the Refresh button on iPhone SE (320 × 568)** — tom: pointer tap timed out 4 times on 3 cards while Tab+Enter worked (`tom/094.png` shows the refresh icon drawn over the sound button).
   - **Fixed after testers:** refresh chrome moved to the top-left as a labelled pill, tabs centered below it, and the pull indicator moved down. Verified sound pointer click toggles `Mute beat` ↔ `Unmute beat`; refresh/sound/tabs no longer overlap at 320 × 568.

3. **Bottom-nav labels truncated at 320 px** (`Leaderbo…`, `Upload b…`) — tom at 320 px (`tom/073.png`, `078.png`).
   - **Fixed after testers:** mobile label font is 9 px under 360 px with no wrapping/truncation; at 320 px every label's scrollWidth equals clientWidth. 360/390/412 px kept 10 px.

4. **Next.js dev "N" indicator overlapped Discover / sidebar Sign out / waveform** — amelie, nadia, arjun (dev-only overlay; e.g. `amelie/172.png`, `nadia/159.png`, `arjun/114.png`).
   - **Fixed after testers:** `devIndicators: false` in `next.config.mjs`; screenshots clean.

5. **Metadata chips clipped mid-text in the horizontal strip** — tom, amelie, arjun (`tom/073.png`, `080.png`).
   - **Fixed after testers:** metadata row now wraps normally on mobile; no horizontal clipping/mask; all chips readable at 320/360/390.

6. **Share and Beat menus ignored Escape and outside clicks; focus left / menu stayed open** — tom (`tom/098–100.png`), amelie (`amelie/163–165.png`), nadia (`nadia/200–205.png`, `223.png`), arjun (`arjun/160.png`, `198.png`).
   - **Fixed after testers:** document-level Escape and pointer-down-outside handlers close both popovers and Escape returns focus to the trigger; comments modal now also closes on Escape. Verified via browser QA.

7. **Search-people dropdown sat under the fixed tabs/chrome and truncated names/handles** — tom (`tom/086.png`). Also placeholder contrast measured 1.04:1 by arjun (`arjun/251.png`).
   - **Fixed after testers:** Header raised above feed chrome (`z-40`), search pill darker with `text-white/75` placeholder, dropdown widened to `min(22rem, 100vw - 1.5rem)`. Verified opaque dropdown above tabs with full names/handles at 320 px.

8. **Pre-existing / non-regression notes**
   - WebKit dev console shows CSP stylesheet warnings (`style-src` nonce/hash) on most pages — already noted in `REPORT-feed.md`; not introduced by this redesign.
   - One-off React hydration warning observed by tom on a fresh signed-in load; not reproduced in later focused runs.
   - fr-FR browser rendered English UI (product has no i18n layer) — not a regression.

## What worked (verified by testers)

- Vertical snap scroll: one card per gesture up/down on all three phone personalities and desktop wheel/Arrow keys/Next/Previous; `scrollTop` moved exactly one card height; page itself did not scroll or bounce; pagination prefetch worked.
- Feed layout: no overlaps between rail, waveform, title/chips, and bottom nav on 360/412 px and desktop; at 320 px after fixes no overlaps either; content fits `100dvh` minus banner.
- Avatars: producers with an uploaded photo key render the circular photo in the feed (dev fixtures `dev_producer_3/5/7/13`); producers without a photo render name initials; no broken-image icons.
- Interactions: Like/Unlike, Mute/Unmute, Comments open/close, Share menu, tag filter and Back to all beats, Refresh feed, Following/For You tabs, Beat menu (desktop) all worked.
- Guest `/explore` fits remaining viewport; no page sideways scroll.

## Paths saved (traces + Playwright specs)

All 16 new paths match their traces under `wat compile --check` (existing older paths remain stale from the previous round).

- **tom (iPhone SE)** — `feed-redesign-sign-in`, `feed-redesign-layout-scroll` (known bug: Follow badge size), `feed-redesign-producer-avatar`, `feed-redesign-interactions`.
- **amelie (Pixel 7)** — `feed-redesign-interactions` (known bug: Follow badge size), `feed-redesign-layout-scroll` (known bug: Follow badge size), `feed-redesign-tag-filter-refresh`, `feed-redesign-producer-profile`.
- **arjun (Galaxy S24)** — `feed-redesign-layout-scroll`, `feed-redesign-basic-interactions`, `feed-redesign-avatar-check`, `feed-redesign-tap-contrast` (known bug: search placeholder contrast).
- **nadia (Desktop Chrome)** — `feed-redesign-sign-in`, `feed-redesign-desktop-scroll` (known bug: Follow badge size), `feed-redesign-layout-avatars`, `feed-redesign-interactions` (known bugs: Share and Beat menus stay open on Escape).

## Replay notes

- `node .agents/skills/web-agent-testers/scripts/wat.ts compile --check`: the 16 new `feed-redesign` tests match their traces; the 40 older tests were already stale before this round.
- Playwright replay against a local production build (`next start` on :3102 with local MinIO env overrides): `tom-feed-redesign-sign-in.spec.ts` passes. Broader replay of all 16 recorded specs is flaky because (a) generated tests fill the login form before client hydration settles in this dev/prod setup, resetting the controlled email input, and (b) several recorded assertions name specific beats/producers from the random feed order at recording time. Focused browser QA and the testers' live runs cover the feature behavior.
