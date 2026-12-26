# Web agent testers — bulk upload feature

Site: `http://localhost:3000` · Date: 2026-12-26 · Personas: Nadia (desktop Chrome), Tom (iPhone SE Safari/WebKit), Arjun (Galaxy S24 Chromium, high contrast). Round 1 tested bulk upload, per-beat artwork, playlists, apply-to-all, accessibility, zoom and touch targets. Round 2 re-tested the fixes with fresh producer accounts.

## Problems found

1. **Profile, Dashboard and Playlists stayed stale after publishing bulk beats until a full reload** — seen by Arjun, Tom, Nadia. Backend and state were correct after reload, but the Upload view did not refresh the owner data after publish. Fixed by refreshing the owner profile and server props on single and bulk publish; verified in round 2 (Nadia and Tom both confirmed immediate Profile/Playlists updates).
2. **New-playlist dialog left keyboard focus behind the modal and did not close on Escape** — Nadia, keyboard. Fixed by using the shared dialog focus trap, autofocusing the playlist title field, and closing on Escape with focus restored. Verified in round 2.
3. **Small touch/click targets** — Tom, Arjun, Nadia. Reorder arrows (13×13), Remove artwork (78×15), Shared price slider (16px high), draft Edit/Delete (15/13px), playlist selects (WebKit native select 21px high). Fixed with larger hit areas and removed WebKit native select appearance (`input-select`). Round 2 verified arrows, slider, Remove artwork and draft controls; a later direct WebKit check after the select fix measured both playlist selects at 46px high with no overflow.
4. **Row without own artwork showed blank chip even when text said it inherits playlist artwork** — Nadia, Tom. Fixed by returning playlist cover art in `/api/playlists/options` and rendering inherited cover thumbnails in the row. Round 2 verified inherited cover preview and custom preview staying distinct.
5. **200% zoom on a 320×568 phone caused horizontal scrolling and cut off Publish; bottom-nav labels overlapped** — Tom. Fixed by making the TagInput and price group shrink/wrap, hiding the Support label at extreme zoom, wrapping the upload mode toggle, and allowing bottom-nav labels to wrap. Direct WebKit check after final fixes: page and body scrollWidth = 160, zero overflowing elements.
6. **Playlist editor kept Save details/cover off-screen and did not close after saving** — Tom. Fixed by moving Save into the sticky modal footer and closing the modal on successful save. Round 2 verified save closes and updates the cover/title.
7. **Dashboard bottom content hidden behind fixed mobile nav** — Arjun. Increased dashboard/profile bottom padding. Changed and covered by layout check; not separately re-measured by the round-2 testers.
8. **Single-beat price slider was still 16px high on desktop** — Nadia, round 2. Fixed with the same 28px slider target height. Code + typecheck verified.

## Remaining minor notes (not fixed in this change)

- Console CSP stylesheet warnings appear in dev mode on every screen. No visible breakage observed; likely dev HMR style injection. Not changed.
- Profile beat cards expose titles to assistive tech but show only artwork visually. Design choice; not changed.
- Direct `/dashboard` URL is a 404 because Dashboard is an in-app view at `/`. Existing SPA routing; not changed.

## What worked well

- Bulk upload handled 2–3 WAVs, per-row distinct artwork stayed on the right row, and published beats showed the correct distinct artwork plus playlist-cover fallback.
- Optional playlists, new playlist creation, shared draft playlists, standalone + playlist mixes, append ordering and the 25-beat cap behaved correctly.
- Apply to all sits directly under Pricing mode; tags, clear-artwork, playlist apply and pricing modes worked.
- Keyboard focus rings, contrast, accessible names, reduced-motion behavior and zoom (desktop) passed; remaining target-size and modal-focus issues were fixed and re-verified.

## Tests

Playwright traces/tests saved under `web-agent-testers/traces/` and `web-agent-testers/tests/`:
- `arjun-bulk-upload-publish.spec.ts` — three WAVs, per-row artwork, shared new playlist, fallback, publish.
- `arjun-standalone-publish-dashboard.spec.ts` — standalone artwork publish and Dashboard count.
- `nadia-bulk-artwork-publish.spec.ts` — per-row artwork, remove artwork, playlist, publish.
- `nadia-bulk-artwork-a11y.spec.ts` — focus, target sizes, contrast, zoom, motion.
- `nadia-bulk-new-playlist-standalone.spec.ts` — row-created playlist and standalone mix.
- `tom-bulk-upload.spec.ts` — mobile artwork, inheritance, publish, playlist edit.
- `tom-bulk-upload-apply-all.spec.ts` — apply-to-all controls and target checks.
- Round-2 paths: `bulk-new-playlist-dialog-keyboard`, `bulk-publish-to-profile-playlists`, `playlist-inherited-cover-editor`, `bulk-control-names-and-single-slider`, `bulk-upload-publish`, `bulk-target-size-audit`.
