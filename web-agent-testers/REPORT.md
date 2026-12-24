# PROD4ME web-agent test report — feed preview protection

Site: `http://localhost:3100` · Date: 2026-12-24
Personas: **nadia** (Desktop Chrome, en-GB), **tom** (iPhone SE, WebKit, en-GB), **arjun** (Galaxy S24, Chromium, en-IN)
Scope: guest feed preview playback, 60s inaudible-watermarked preview delivery, sound control, beat detail player, and producer upload with preview start offset.

## Problems found (most serious first)

1. **First tap on “Unmute beat” sometimes left playback muted (sure; nadia/tom/arjun).**
   - After scrolling to the next beat, or while the preview was still loading on iPhone, the first tap stayed as “Unmute beat”; a second tap was needed.
   - Cause: autoplay/load promise races with the explicit tap, and the tap was ignored while the active-slide prop settled.
   - Fix applied: optimistic sound state in the feed audio effect + tap handler, attempt generation token so stale play promises cannot undo a tap, and no `active` guard on a visible sound button.
   - Retest: Chromium Galaxy S24 and WebKit iPhone SE — first tap becomes “Mute beat”.

2. **Pending preview beat showed a disabled sound button with no visible explanation (sure; tom).**
   - “Window Loose Beat” had `previewStatus=PENDING` and was disabled; only screen-reader text existed.
   - Fix applied: visible status pill (“Preview processing…” / “Preview unavailable”) beside the waveform and matching accessible button label. Top 10 pending catalog entries were backfilled in local R2; the beat now reaches `READY`.
   - Retest: no disabled READY beat; pending status is visible and fail-closed.

3. **Share count clipped on iPhone SE (320×568) (sure; tom).**
   - Bottom “0” under Share was cut by the viewport edge.
   - Fix applied: compact action-rail spacing and extra bottom padding.
   - Retest: share count bottom is 552px in a 568px viewport (16px margin).

4. **Preview start offset validation only discovered on submit (friction; nadia).**
   - `0.5` and `1` failed only after pressing Publish; the hint did not say whole seconds/less than beat length.
   - Fix applied: inline validation under the field, clearer helper copy, and error text for 1-second beats (“use 0”). Also enlarged the range-slider hit area to 24px.
   - Retest: inline errors appear for `0.5` and `1`; slider measured 24px high.

5. **Preview-processing check false-positive (test artifact; nadia/tom).**
   - Old local seeded beats were still PENDING and exposed screen-reader status text; not a playback failure. New uploads and backfilled beats reach `READY`.

6. **CSP console warnings on every screen (preexisting; tom).**
   - Browser reports a report-only style-src CSP warning; not introduced by preview protection and not blocking playback. Left as-is.

## What worked well

- Guest Explore download/playback worked on Chromium and WebKit: no “Preview unavailable”, waveform/timer/seek active, playback service issues `/api/playback/<beatId>` redirects.
- Upload with `tone-a.wav`, title, FREE price and preview start worked; “Beat published” confirmed, new beat reached `previewStatus=READY`.
- Beat detail preview played with keyboard Space; no stuck preview states on READY beats.

## Saved paths / tests

- `web-agent-testers/tests/nadia-preview-guest-audio.spec.ts` — guest Explore preview + mute toggle.
- `web-agent-testers/tests/nadia-upload-free-preview.spec.ts` — producer sign-in, upload free beat with preview offset.
- `web-agent-testers/tests/tom-mobile-preview-{play,next,stuck}.spec.ts` — iPhone SE feed playback and pending beat.
- `web-agent-testers/tests/tom-beat-preview-processing.spec.ts` — pending preview status.
- `web-agent-testers/tests/arjun-{explore-guest-preview,android-home-preview,beat-detail-preview}.spec.ts` — Android guest feed/detail playback.

Persona reports: `web-agent-testers/runs/nadia/report.md`, `tom/report.md`, `arjun/report.md`.

## Verification after fixes

- `pnpm exec tsc --noEmit` passed.
- `pnpm test` — 73 passed.
- `pnpm exec eslint components/app/feed.tsx components/app/upload.tsx lib/preview/audio-tools.ts lib/preview/watermark.ts` passed.
- Playwright Chromium Galaxy S24 + WebKit iPhone SE: first-tap fix passed, share count margin 16px.
- Upload inline errors and 24px price slider verified in browser.
- `pnpm next build` passed before final fixes; rerun after fixes: see deployment notes.
