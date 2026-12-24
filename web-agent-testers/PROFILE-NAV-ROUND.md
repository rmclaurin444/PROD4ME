# Profile beat navigation + history round

Date: 2026-12-24. Testers: `nadia` (desktop Chrome producer) and `amelie`
(Pixel 7 Chromium dark producer) on local `:3101`.

## Findings

- Own-profile grid beat clicks already stayed on profile and opened the owner
  Preview overlay on desktop and mobile (could not reproduce the exact reported
  bug there).
- Visitor/other producer profile (`/?user=...`): clicking a public beat replaced
  the profile with the For You feed, sometimes showed the wrong beat, and left
  the old `?user=` URL. That matched the reported "beat click ? For You feed".
- Owner playlist beat rows (`BUY / OFFER`) opened Purchase Options / Get Free
  for the owner's own beats.
- Saving a Playlist edit could trigger `router.refresh()` navigation; restored
  profile tests could intermittently drop back to the feed.
- Owner Preview on mobile: floating `Insights` button covered `Save beat`.
- Search dropdown stayed open over profile/Dashboard; Escape/outside click did
  not close it.
- Browser Back did not restore previous internal views (Leaderboard ? Profile ?
  Back ? `about:blank` / stale view).

## Decisions confirmed by user

Q1–Q6: fix all profile beat entry points; visitor overlay is interactive
(playback, like/save/comment/share/buy/offer, no owner insights/edit); keep
profile URL unchanged and push history state so Back closes the overlay; own
playlist beat rows open owner Preview and hide Buy/Offer; fix general in-app
Back history; include playlist save stability, mobile Insights placement, and
search dropdown dismissal.

## Changes

- `components/app/preview-overlay.tsx`: controlled owner/visitor overlay with
  render prop; owner keeps Insights button in the top bar (never covering
  Feed controls), visitor renders interactive Feed cards.
- `components/app/app-shell.tsx`: native history-state navigation for internal
  views and `?user=` profiles; profile beat overlays push a same-URL history
  state so X/Esc/Back close the overlay while staying on the profile. Own
  profile data (beats + playlists) updates locally after playlist edits instead
  of `router.refresh()`; own playlist rows open owner Preview; visitor profile
  rows/other-profile tiles open visitor overlay over the profile.
- `components/app/profiles.tsx`: playlist beat row is a preview button; owner
  hides Buy/Offer, visitor keeps it; clickable row opens the profile overlay.
- `components/app/header.tsx`: closes search dropdown on Escape, outside click,
  refocus, and view change.
- Added `web-agent-testers/diagnostics/profile-nav-verify.mjs` (31 checks).

## Verification

- `profile-nav-verify.mjs`: 31/31 passed, covering:
  - own profile overlay open/close/Esc staying on profile; own playlist beat
    owner overlay; playlist save stays profile with confirmation;
  - Leaderboard ? Profile ? Back ? Leaderboard ? Back ? Feed;
  - visitor profile beat overlay stays on `?user=`, shows clicked beat, has
    Like/Save/Buy controls, closes back to profile; Back returns to previous
    in-app profile;
  - search dropdown Escape/outside/reopen; mobile Insights vs Save bounding
    boxes no overlap and Save visible.
- Visitor overlay Like and Save toggled true then restored false.
- `tsc --noEmit` passed; Vitest 13 files / 68 tests passed.
