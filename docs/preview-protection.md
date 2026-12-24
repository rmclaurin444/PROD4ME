# Feed preview protection

## What changed

- A producer's uploaded file is the **master**. It stays in the private R2 bucket
  and is only read by the preview worker or returned by the license/free download
  endpoints (`/api/beats/[id]/download`, `/api/licenses/[id]/download`).
- The feed never receives the master key or a master presign. `shapeBeat` exposes
  `audioUrl = /api/playback/<beatId>` only when a preview is `READY`.
- The preview worker trims `previewStartSec` .. +60s, fades the cut, and stores a
  private lossless FLAC base at `previews/<producerId>/<beatId>/base.flac`.
- `GET /api/playback/<beatId>`:
  1. reads or creates an HttpOnly `p4m_playback` cookie (random token, 90 days),
  2. stores only token/watermark/IP/UA hashes,
  3. rate-limits to 60 requests/minute per session,
  4. renders a 128 kbps AAC-LC M4A from the FLAC base with `audiowmark` and the
     session's 128-bit payload (inaudible, no audible tag),
  5. caches that render per `(session, beat)` in R2 for 30 days,
  6. logs `PlaybackAccess` and redirects to a 10-minute presigned URL.
- There is **no master fallback** when the preview is missing or still processing.

## Server prerequisites

Install these on the Railway web service (or point the env vars at binaries):

- `ffmpeg`
- `ffprobe` (ships with ffmpeg)
- [`audiowmark`](https://github.com/swesterfeld/audiowmark)

Generate the watermark key once and keep it secret. Losing it makes old leaks
undecodable; leaking it lets someone strip marks.

```bash
audiowmark gen-key audiowmark.key
```

Set Railway variables:

```bash
AUDIOWMARK_KEY_PATH=/data/audiowmark.key
# optional overrides:
# FFMPEG_PATH=ffmpeg
# FFPROBE_PATH=ffprobe
# AUDIOWMARK_PATH=audiowmark
# AUDIOWMARK_STRENGTH=10
# PLAYBACK_LOG_SALT=<openssl rand -hex 32>
```

If `AUDIOWMARK_KEY_PATH` or `audiowmark` is missing, playback fails closed with
503. It never serves an unmarked preview.

## Deploy + backfill

1. Publish the image with ffmpeg/audiowmark available.
2. Apply the Prisma migration: `pnpm db:deploy` (Railway pre-deploy already runs
   this for the web service).
3. Run the backfill once so existing catalog beats have previews:

   ```bash
   pnpm preview:backfill
   ```

   On Windows/local, `.env.local` holds the R2 credentials; the script loads
   both `.env` and `.env.local` when present.

4. New uploads/edited start offsets queue a build immediately. Add a Railway cron
   service that calls `GET /api/cron/build-previews` every 5 minutes with
   `Authorization: Bearer $CRON_SECRET` to retry PENDING rows (for example
   `sh -c 'curl -fsS -m 55 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/build-previews"'`).
5. The existing hourly `cron-expire-offers` job now also removes expired
   playback artifacts, sessions and access logs older than 90 days.

## Leak investigation

`scripts/decode-leak.ts` is read-only and prints the playback session, account
(if signed in), hashed network identifiers, and recent beats issued:

```bash
node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/decode-leak.ts leaked-file.mp3
node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/decode-leak.ts leaked-file.mp3 --json
# or: pnpm preview:decode-leak leaked-file.mp3
```

Review high-confidence matches manually before banning an account, revoking
selling access, or filing a DMCA takedown. A damaged extraction can return no
payloads or an unrelated 128-bit string; only matches present in
`PlaybackSession.watermarkId` are treated as hits.

## Native shell (Capacitor)

The mobile app is a Capacitor shell that loads the existing Next.js site and
adds controls browsers do not have. It is not a separate web codebase.

```bash
CAPACITOR_SERVER_URL=https://prod4me.studio pnpm exec cap sync
pnpm cap:android   # Android Studio
pnpm cap:ios       # Xcode (macOS)
```

- **Android** (`android/`):
  - `FLAG_SECURE` excludes the app window from screenshots/screen recordings.
  - `allowAudioPlaybackCapture="false"` + `AudioManager.setAllowedCapturePolicy(ALLOW_CAPTURE_BY_NONE)`
    opts out of internal audio capture on Android 10+.
  - Android 15/API 35 `addScreenRecordingCallback` notifies the web layer.
  - `MainActivity` applies protection before the WebView loads.
- **iOS** (`ios/`):
  - `UIScreen.isCaptured` + `capturedDidChangeNotification`; iOS cannot block
    capture, so `PlaybackGuard` pauses audio, blocks the UI, and logs the event.
  - FairPlay does not protect audio, so detection + stop playback is required.
- **Shared JS** (`components/app/playback-guard.tsx`, mounted in `Providers`):
  - calls `PlaybackGuard.enable()`,
  - when capture is reported: pauses every `<audio>`, sets `captureBlocked`
    (feed/leaderboard refuse to play), shows a full-screen warning, and POSTs
    `/api/playback/capture-event` with platform for abuse review.
- Web browsers still cannot detect OS recorders. Web playback stays a 60s
  **inaudible-watermarked** preview; `Permissions-Policy: display-capture=()`
  only blocks the page's own `getDisplayMedia()` call.
- Google OAuth inside a plain WebView can be rejected by Google; password login
  works. If Google SSO is required in the app, add a system-browser OAuth flow
  (for example `@capacitor/browser` + deep link callback) before release.

## Limits and privacy

- No audible watermark or audible tag is ever embedded.
- Physical camera/microphone recording, rooted/jailbroken devices, and a second
  device cannot be prevented. The inaudible mark still traces downloadable leaks.
- Playback logs store SHA-256 token hashes and HMAC hashes of IP/user agent, not
  raw values. Sessions and access logs expire after 90 days; cached watermarked
  renders expire after 30 days.
- Terms and privacy copy were updated to describe preview-only watermarked feed
  playback and playback-protection data.
