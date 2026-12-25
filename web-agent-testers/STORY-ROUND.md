# Instagram Story video sharing round

Date: 2026-12-25. Testers: `nadia` (desktop Chrome) and `arjun` (Galaxy S24
Chromium, 360×780) on local `:3101`, with retest runs after fixes.
Reports: `web-agent-testers/runs/{nadia,arjun}/report.md` (pre-fix copies:
`report-before-fixes.md`).

## Decisions confirmed

- Server-rendered **1080×1920 H.264/AAC MP4** with beat audio embedded, cached
  in R2 under `stories/<beatId>/<contentHash>-<duration>s.mp4`.
- 1–30s selector (default max = min(30s, beat duration)); audio plays **once,
  no loop/repeat**; short beats end at their actual audio length.
- Any signed-in user can share any **PUBLIC** beat; audio uses the same source
  the feed plays. Private beats have no Story sharing.
- Visual: full-bleed artwork (with inherited playlist/default preset fallback),
  animated waveform, title, `@producer`, BPM/key/tags, PROD4ME branding, CTA.
- Modal flow: prepare/load preview → play actual video preview with sound →
  `Share to Instagram Story` (Web Share MP4 file where supported),
  `Download MP4`, `Copy link`, manual link-sticker instructions.
- Desktop/unsupported fallback: Download video + Copy link; no fake share.
- Link: public `/beats/<id>?utm_source=instagram&utm_medium=story`; normal beat
  Share copy link also uses public `/beats/<id>`.
- Analytics: one `SHARE` event (weight 3) per opened modal when OS share
  resolves or Copy Link succeeds, metadata `{ channel: 'instagram_story' }`;
  Download alone counts nothing; repeat clicks guarded.
- On-demand render cached; cleared on beat edit/delete, visibility change, and
  inherited playlist cover changes.

## Implementation

- `app/api/beats/[id]/story/route.ts`: authenticated POST returning MP4 bytes;
  validates length, public visibility, caches, returns `video/mp4`.
- `lib/stories.ts` + `lib/story-config.ts`: ffmpeg render (cover/preset
  background, dark scrim, `showwaves` waveform, drawtext via bundled
  `assets/fonts/Geist-Regular.ttf`, H.264/AAC, faststart, no audio loop),
  content-hash cache, in-flight dedupe, beat/playlist cache invalidation.
- `components/app/share-story-modal.tsx`: duration slider + presets, accessible
  Play/Pause preview button (no tiny native controls), Share/Download/Copy
  actions, unsupported-browser fallback, single-count guard, focus/scrim/Escape
  close, scroll lock.
- `components/app/story-share-button.tsx` + public beat page: signed-in Story
  share entry point.
- `components/app/feed.tsx`: share menu adds **Share to Instagram Story** for
  public beats; normal copy uses public `/beats/<id>` + clipboard fallback;
  owner preview hides dead Share control; close-modal focus restoration.
- `components/app/app-shell.tsx`: Story modal state, pauses underlying Feed
  audio while open and resumes in the user gesture preserving unmuted state,
  records `SHARE` with channel once.
- `lib/media-playback.ts`, `lib/clipboard.ts`: gesture-safe resume and
  clipboard fallback helpers.
- `lib/storage.ts`: added server-only `getObjectBytes`.
- `nixpacks.toml` + `.env.example` + `DEPLOY.md`: ffmpeg installation and Story
  deployment notes.

## Web-agent tester findings fixed

- Unmuting/playing feed or overlay beat now stays unmuted and resumes from the
  same position after closing Story modal (3/3 previous mute regressions).
- Normal Share-menu Copy link copies the right public link with fallback,
  visible "Link copied!" feedback, and no false share count on failure.
- Slider target now 44px tall; Retry 36px tall; error alert has sentence
  spacing and accessible Retry.
- Replaced tiny/invisible native video controls with a 44px accessible
  Play/Pause preview button (visible focus + high contrast, plays once).
- Unsupported Share button is disabled and labelled `Use download + link
  below`; single fallback notice (no duplicate error alert).
- Focus returns to the Share beat trigger after X/Escape from feed/profile.
- Own private beat owner preview no longer shows a dead Share button.
- Modal backdrop click closes; compact mobile preview puts primary actions in
  view; `Max Ns` label replaces misleading `Full 30s` on long beats.
- Repeated Copy link while "Link copied" does not add another share.

Known environment-only items: local 65s "Full Length Watermark Test" audio
object is missing from local MinIO (`NoSuchKey`), so its Story render returns
503 (same beat's page preview is unavailable); hydration mismatch warning
reported by one tester did not reproduce in a clean logged-in browser console
and is not Story-specific.

## Verification

- `web-agent-testers/diagnostics/story-verify.mjs`: 26/26 passed — API errors
  (401/400/404), cached/fresh durations, MP4 duration/3s/6s, preview play
  toggle, no loop, mocked OS share MP4 file, single SHARE channel event,
  Copy Link UTM URL/single count, desktop Download + fallback, guest no button.
- `web-agent-testers/diagnostics/story-fixes-verify.mjs`: 20/20 passed —
  unmuted feed resume, focus restoration, slider 44px, normal Share copy link,
  Story copy double-click guard, unsupported disabled button, Retry 36px/message
  spacing, private preview Share hidden.
- Private beat Story API returns 404; editing beat clears cached Story and next
  request rerenders (`X-Story-Cached: 0`).
- `nadia` retest: all fixed items PASS; `arjun` retest: all 5 groups PASS.
- `tsc --noEmit` passed; Vitest 13 files / 68 tests passed.
