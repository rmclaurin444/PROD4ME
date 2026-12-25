# Purchase audio pause + saved/library profile previews round

Date: 2026-12-24.

## Decisions (one grilling round each)

### Purchase modal audio
- Pause immediately when `Purchase options` opens (BUY NOW, MAKE OFFER, GET FREE),
  stay paused through embedded Stripe form and free/offer confirmations.
- Close without purchase: resume the same beat from the same timestamp and
  preserve muted/unmuted state only if it was actively playing before; manual
  pauses stay paused.
- Applies to home feed and visitor-profile overlay Feed audio; other modals
  unchanged.

### Saved / bought beat previews
- Owner-only sections: Artists keep My Library + Saved Beats; Producers get
  Saved Beats too. Visitors never see them.
- Tapping a card opens the interactive profile beat overlay over the profile;
  Download remains a separate button on library rows. Library preview plays the
  same preview stream as feed; full master remains download-only.
- Saved Beats loads complete shaped data for all saved IDs (even outside the
  recent feed) and updates live while saving/unsaving.
- Overlay swipes through the whole saved/library collection.
- Licensed beats later made private remain resolvable/previewable for the
  licensee; saved-only private beats stay hidden.

## Changes

- `components/app/feed.tsx`: `paused` prop pauses active audio without resetting
  position/mute state and resumes from the same point when released.
- `components/app/app-shell.tsx`: passes `paused={Boolean(purchase)}` to Feed
  cards; fetches full shaped saved/library beats; opens saved/library collections
  in the profile overlay (including history source restore for Back/Forward);
  passes saved/library preview handlers to own profiles.
- `components/app/profiles.tsx`: My Library rows have a preview button plus
  separate Download; Saved Beats cards are preview buttons with empty state;
  ProducerProfile owner now shows Saved Beats.
- `app/api/beats/by-ids/route.ts`: authenticated resolver for public beats, own
  beats, and licensed beats (licensee keeps access to private licensed beats;
  non-licensed private saved beats excluded).

## Verification

- `web-agent-testers/diagnostics/purchase-library-verify.mjs`: 25/25 passed:
  - BUY NOW on paid beat in visitor overlay opens Purchase options, pauses
    audio immediately, keeps timestamp fixed while open, resumes from same
    position/muted state on close;
  - artist Saved Beats preview (out-of-feed saved paid beat) and My Library
    preview (owned beat shows IN LIBRARY, Download stays separate);
  - producer own profile Saved Beats preview;
  - licensed private beat resolves for licensee, not for non-licensee.
- Home feed BUY NOW also verified pauses and resumes audio on close.
- `tsc --noEmit` passed; Vitest 13 files / 68 tests passed.
