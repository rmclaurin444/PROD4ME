# Feed preview protection

## What changed

- A producer's uploaded file is the **master**. It stays in the private R2 bucket
  and is only read by the preview worker or returned by the license/free download
  endpoints (`/api/beats/[id]/download`, `/api/licenses/[id]/download`).
- Every feed play is **full-length**, starts at 0, loops, and is **always**
  inaudibly watermarked. There is no unwatermarked mode and no 60s clip/start
  offset field.
- The feed audio is 160 kbps AAC-LC stereo M4A (metadata stripped) encoded from
  a full-length lossless FLAC base at
  `previews/<producerId>/<beatId>/full/base.flac`.
- `shapeBeat` exposes `audioUrl = /api/playback/<beatId>` only when
  `previewStatus = READY`. There is **no master fallback**.
- `PREVIEW_VARIANT_COUNT` (default 16) watermark variants are cached per beat.
  Sessions map deterministically to a slot; a recovered mark identifies the
  beat + variant cohort, plus individual session access logs.

## Build pipeline (producer wait, not listener wait)

1. Master → full-length PCM WAV (`ffmpeg`; no trim/fade).
2. WAV → FLAC base uploaded to R2; waveform peaks parsed directly from WAV.
3. Clear stale artifacts/variants/warm jobs.
4. **Render pinned slot 0** (160 kbps AAC + `audiowmark`) before marking READY.
   A listener never triggers `ffmpeg`/`audiowmark`.
5. Mark beat `READY`. Feed cards showing `PENDING` poll
   `GET /api/beats/preview-status` every 2.5s and update without a reload.

If `audiowmark` or its key is missing, slot 0 fails, the beat becomes `FAILED`,
and nothing unmarked is served.

## Playback (zero wait)

`GET /api/playback/<beatId>`:

1. Reads/creates the HttpOnly `p4m_playback` cookie (random token, 90 days);
   stores only hashed token/IP/UA.
2. Rate-limits 60 requests/minute per session.
3. Reuses the session's pinned `PlaybackArtifact` if valid.
4. Otherwise checks the session's desired slot variant (cached row + R2 object):
   - cached → use it;
   - cold slot → **serve cached pinned slot 0 immediately** and queue the
     missing slot in `PreviewWarmJob`. No render in the playback request.
5. Logs `PlaybackAccess` and redirects to a 10-minute presigned URL.

### Variant cache + warm queue

- Slot 0 is rendered during the build and has `expiresAt = null` (pinned until
  preview is replaced or beat deleted).
- Other slots are shared cache objects (`full/variants/<slot>.m4a`), created
  lazily by the background warm worker only after a session hits that slot.
- `PreviewWarmJob` rows are claimed by `GET /api/cron/warm-variants`
  (`Authorization: Bearer $CRON_SECRET`), which renders up to 10 jobs at
  **concurrency 2**. Run every minute. Failures retry up to 3 times.
- Each session artifact is pinned for 30 days; changing slots later would break
  its leak trail, so it keeps the object it was first served.

## Server prerequisites

Install on the Railway web service (or point env vars at binaries):

- `ffmpeg`
- `ffprobe` (ships with ffmpeg)
- [`audiowmark`](https://github.com/swesterfeld/audiowmark)

Generate the watermark key once and keep it secret:

```bash
audiowmark gen-key audiowmark.key
```

Railway variables:

```bash
AUDIOWMARK_KEY_PATH=/data/audiowmark.key
# optional:
# FFMPEG_PATH=ffmpeg
# FFPROBE_PATH=ffprobe
# AUDIOWMARK_PATH=audiowmark
# AUDIOWMARK_STRENGTH=10
# PLAYBACK_LOG_SALT=<openssl rand -hex 32>
# PREVIEW_VARIANT_COUNT=16
# PLAYBACK_WATERMARK_SECRET=<random 32-byte hex>
```

## Deploy + catalog cutover

1. Apply additive migrations (`pnpm db:deploy` in Railway pre-deploy). Old
   deployed code keeps working during the rollout.
2. Pre-stage full-length full renders for every existing beat while the old 60s
   feed stays live:

   ```bash
   # local Windows: .env holds preview tools + .env.local holds R2 secrets
   pnpm preview:backfill
   # large catalog / faster:
   node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/build-previews.ts --all --concurrency 8
   # retry failures:
   node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/build-previews.ts --all --retry-failed --limit 100
   ```

   Each beat gets the full-length base + pinned slot 0 before its `READY` key
   flips; old 60s preview files are overwritten/cleaned after cutover. A beat is
   never served unwatermarked during the transition.
3. Once all beats are `READY` with full-length renders, deploy the new app
   version. Verify old 60s artifacts are cleared (the build step clears stale
   `PlaybackArtifact`/`PreviewVariant`/warm rows per beat; run `cleanupPlaybackData`
   via the hourly `cron-expire-offers` job for expired rows).
4. Add Railway cron services:
   - `cron-build-previews` every 1–5 min:
     `curl -fsS -m 55 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/build-previews"`
     (processes up to 20 pending previews at concurrency 4).
   - `cron-warm-variants` every minute:
     `curl -fsS -m 55 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/warm-variants"`
   - existing hourly `cron-expire-offers` cleans sessions/access/legacy artifacts,
     unpinned variants after 90 days unused, and old rate limits.

## Leak investigation

`scripts/decode-leak.ts` is read-only:

```bash
node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/decode-leak.ts leaked-file.mp3
node --env-file-if-exists=.env --env-file-if-exists=.env.local scripts/decode-leak.ts leaked-file.mp3 --json
# or: pnpm preview:decode-leak leaked-file.mp3
```

It prints the decoded variant payload, beat, slot, cohort sessions (up to 50)
and their recent accesses; legacy pre-variant session marks are also supported.
Review high-confidence matches manually before banning an account, revoking
selling access, or filing a DMCA takedown. A damaged extraction can return extra
128-bit strings; only payloads in `PreviewVariant.watermarkId` (or legacy
`PlaybackSession.watermarkId`) are treated as hits.

## Native shell (Capacitor)

- Android: `FLAG_SECURE`, `allowAudioPlaybackCapture="false"`,
  `ALLOW_CAPTURE_BY_NONE`, Android 15 `addScreenRecordingCallback`.
- iOS: `UIScreen.isCaptured` + notification → pause/mute + overlay.
- Shared JS guard pauses every `<audio>`, blocks feed playback, and logs
  `/api/playback/capture-event`.
- Web browsers cannot detect OS recorders; web audio is always watermarked.
- Google OAuth in a plain WebView may require a system-browser flow; password
  login works.

## Limits and privacy

- No audible watermark or tag is ever embedded.
- Physical camera/mic recording, rooted/jailbroken devices and a second device
  cannot be prevented. Forensic mark traces downloadable leaks to beat + slot
  cohort (or legacy session), not guaranteed to one listener.
- Playback logs store hashed token/IP/UA, not raw values. Sessions/access logs
  expire after 90 days; artifacts 30 days; unpinned variants 90 days unused.
- Terms/privacy copy describes full-length watermarked feed playback and
  playback-protection data.
