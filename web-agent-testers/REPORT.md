# PROD4ME web-agent test report — full-length watermarked feed audio

Site: `http://localhost:3000` · Date: 2026-12-24
Personas: **nadia** (Desktop Chrome, producer), **tom** (iPhone SE, WebKit), **arjun** (Galaxy S24, Chromium).
Scope: full-length 160 kbps watermarked feed previews, pinned slot-0 build, cold-slot fallback + warm queue, polling pending previews, upload without start-offset, feed/detail playback, waveform progress.

## Problems found + fixes

1. **Upload blocked by R2 CORS (`net::ERR_FAILED`) — nadia.**
   - Bucket allowed only `http://localhost:3000`, not `localhost:3100` or `https://prod4me.studio`.
   - Fix: updated `docs/bucket-cors.json` with `prod4me.studio`, `www.prod4me.studio`, `prod4me.com`, localhost:3000 and localhost:3100. Local tests run on port 3000. Bucket CORS still needs applying with a bucket-config-capable token.

2. **Feed waveform bars did not visibly fill — arjun.**
   - `duration` stayed `0` when audio metadata loaded before hydration/effect reset, so `progress = currentTime / duration` stayed 0; only time labels changed.
   - Fix: seed duration from `audio.duration` in effect + refresh on `onCanPlay`. Recheck passed: white played bars fill from left and slider value advances.

3. **Full-length feed sound auto-started on/muted state race — tom.**
   - Trying unmuted autoplay could succeed after a prior gesture and leave the button inconsistent across sessions.
   - Fix: every newly active beat now starts muted (`Unmute beat`); one tap unmutes. Recheck passed on iPhone SE: starts muted, one tap → `Mute beat` with advancing 1:05 timeline.

4. **Beat detail preview not operable via accessibility list — tom/arjun.**
   - Native `<audio controls>` was not discoverable as a button in wat's screen list.
   - Fix: added explicit `Play preview` / `Pause preview` button in `BeatPreviewAudio`. Recheck passed: tap switches to Pause and playback advances (`01:05` duration).

5. **Beat title keyboard focus clipped by line clamp — arjun.**
   - Outline was clipped by the 2-line title box.
   - Fix: focus-visible white background highlight + black text. Recheck passed (`shown`, 21.0:1).

6. **Local old corpus beats unavailable / pending — expected local data state.**
   - Several local seed beats have missing R2 masters or old 60s keys and show unavailable/processing; new upload and full-length tests passed. Production cutover requires full backfill (docs/preview-protection.md).

7. **Preexisting report-only CSP stylesheet warnings + artwork 404 — tom.** Not introduced by preview protection; left as-is.

## Verified full-length flow

- `tone-long.mp3` (65s) upload: no start-offset field; `1:05` shown; FREE publish succeeded.
- "Full Length Watermark Test" appeared in guest `/explore` at `1:05`, immediately playable via cached pinned slot 0; cold slot fallback queued a warm job without blocking playback (~0.4s local).
- First tap unmute plays; waveform/time advance; detail page play button plays 65s preview.
- Direct integration test: 65s source → full-length FLAC base + slot 0 (`expiresAt: null`) → cold playback served slot 0 + queued desired slot → warm worker rendered desired slot at concurrency 2.

## Saved paths / tests

- Nadia: `nadia-upload-full-length`, `nadia-explore-full-length`, `nadia-explore-unmute-full-length`.
- Tom: `tom-watermark-recheck-feed-and-preview`, `tom-watermark-share-sheet`.
- Arjun: `arjun-feed-unmute-65s`, `arjun-detail-preview-audio`, `arjun-recheck-feed-waveform`, `arjun-recheck-title-focus-highlight`.

Persona reports: `web-agent-testers/runs/{nadia,tom,arjun}/report.md`.

## Checks

- `pnpm exec tsc --noEmit` pass
- `pnpm test` — 76 passed
- `pnpm build` — pending final build
- ESLint changed files pass (only preexisting style warnings)
