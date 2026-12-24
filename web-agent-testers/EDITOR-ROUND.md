# Playlist cover inheritance + beat/playlist editing round

Date: 2026-12-23/24. Local `:3100` test run with six web-agent testers:
nadia (producer desktop Chrome), ines (producer desktop Firefox), amelie
(Pixel 7 dark mode), arjun (Galaxy high contrast), paul (visitor keyboard
Safari), tom (visitor iPhone SE).

## Delivered

- Beats without their own artwork inherit their playlist cover at read time
  (`ShapedBeat.artSource` = `beat | playlist | none`). Playlist cover changes
  update inherited beats immediately; per-beat artwork still overrides it.
  Standalone no-art beats keep the default preset.
- `Visibility` enum (`PUBLIC` default, `PRIVATE`) on `Beat` and `Playlist`.
  Private items are hidden from Discover/Explore, feed, public profiles,
  search, leaderboard, public APIs, purchase/checkout, comments and playback.
  Owners see private items with a Private badge; public playlists hide private
  beats from visitors; existing licensees keep access. Delete rules stay
  blocked for sold/licensed/exclusive-sold beats.
- Full beat editor (`components/app/beat-editor.tsx`) opened from both
  Dashboard and own Profile: title, BPM, key, tags, artwork upload/preset/
  remove, audio replacement, prices, visibility. Replaced R2 objects cleaned up
  after save.
- Shared playlist editor (`components/app/playlist-editor.tsx`) opened from
  both Dashboard and own Profile: title, description, cover upload/preset/
  remove, visibility, add/remove/reorder beats, bulk price, delete.
- Bulk upload automatically gives beats without own artwork the playlist cover;
  manual `USE PLAYLIST ARTWORK` remains an override action.

## Web-agent tester findings fixed

- All upload dropzones now expose labelled, keyboard-focusable file inputs
  (bulk upload audio, playlist/beat artwork, beat audio replacement).
- Profile playlist cards now render playlist preset and uploaded covers.
- Playlist bulk price updates the modal rows immediately; save confirmation is
  shown at the top of the modal.
- `Remove custom cover/artwork` targets raised to >= 36px height.
- Owner beat grid edit/delete controls are compact icon buttons so they no
  longer cover most of the mobile artwork; Private playlist badge no longer
  clips with long titles.

## Verification

- `web-agent-testers/diagnostics/editor-verify.mjs` — 20/20 passed.
- `web-agent-testers/diagnostics/editor-fixes-verify.mjs` — 12/12 passed
  (labelled file inputs, preset covers, immediate bulk price refresh, top save
  confirmation, target sizes, bulk-upload cover inheritance, compact owner
  controls).
- `pnpm exec tsc --noEmit` clean on the committed tree.

Known non-bugs / existing behavior: signed-out profile links redirect to
login; feed beat pages outside this round's scope may still show preview
processing in local dev until preview artifacts build.
