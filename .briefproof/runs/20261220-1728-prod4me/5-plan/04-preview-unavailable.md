# T04 · "Preview unavailable" caught after hydration (R04 of this run = base R53)

Goal: spec §4.

Owns (nothing else):
- `components/app/beat-preview-audio.tsx`
- a new test file `scripts/beat-preview-audio.test.ts`, only if the logic can be
  tested in Node (e.g. a pure `isAudioUnavailable(el)` helper in the same component
  file or a sibling `lib/audio-state.ts`, which this ticket also owns)

Acceptance:
1. After mount, a ref check shows the message if `audio.error` is set or
   `networkState === HTMLMediaElement.NETWORK_NO_SOURCE` (3). `onError` and
   `onCanPlay` stay. Same text, with `role="status"`.
2. Browser check with headless Playwright (installed into a temp folder only), on
   the dev server `pnpm dev -p 3104` and on a production build on 3104:
   - a beat whose `audioUrl` returns 404 shows "Preview unavailable" on
     `/beats/<id>` within 2 s;
   - a playable seeded beat does not show it.
   Use `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/prod4me_t04`
   (create it, migrate and seed it, and drop it when done). Set the broken
   beat's `audioUrl` in that database only. Never use `prod4me`.
3. `npx tsc --noEmit` passes. Stop every server you start, by its PID. Remove
   `.next` build output only if you created it in a way that would break another
   dev server. Note: another ticket may run `next dev` on port 3102 later, not at
   the same time.
