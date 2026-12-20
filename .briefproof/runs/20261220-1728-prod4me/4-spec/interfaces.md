# Interfaces (change run 20261220-1728)

The base run was a check run and has no interfaces.md; this file starts fresh and
covers only what this change touches.

## Project rules
- Next.js 16 (Turbopack). Read the relevant guide in `node_modules/next/dist/docs/`
  before writing Next-specific code (AGENTS.md). `proxy.ts` is the middleware.
- React Strict Mode is on in dev: every mount effect runs mount → cleanup → mount.
  Code must be correct under that order.
- TypeScript strict; `npx tsc --noEmit` must pass. ESLint: no new errors.
- Node tests: `node --env-file=.env --env-file=.env.local --test scripts/<name>.test.ts`.
  For any test that touches the database, point DATABASE_URL at a throwaway database
  (e.g. `prod4me_check` on localhost:5433, user/pw postgres; create it with
  `pnpm exec prisma migrate deploy`, `pnpm seed`,
  `node --env-file=.env scripts/seed-recommendations.ts`), never the owner's `prod4me`.
- Never print secret values. Never send email to any address but `*@resend.dev`.
  Stripe test keys only.
- Do not run `docker compose`; do not stop containers.

## Boundaries touched
- `lib/email.ts`: `sendEmail(opts) → Promise<SendEmailResult>` where
  `SendEmailResult = { sent: boolean; id: string | null; from?: string; fallback?: boolean }`.
  Built by T01: also exports `deliverEmail({ send, provider, from, production, message })`,
  `senderRejection(error, from?)`, types `SendFn`, `OutgoingEmail`, `SenderRejection`. `DEFAULT_EMAIL_FROM`
  stays exported. Fallback only when `NODE_ENV !== 'production'` and not FreeResend.
- `scripts/check-email.ts`: CLI, exit 0 only on `last_event === "delivered"`.
- `lib/feed-deep-link.ts`: pure helpers for the mount/deep-link ordering; no React
  imports, so node tests can import it. `components/app/app-shell.tsx` uses them.
- `lib/recommendations/feed.ts`: `getFeedPage(userId, opts) → { beats, nextCursor, coldStart, caughtUp }`
  unchanged in shape.
- `components/app/beat-preview-audio.tsx`: `BeatPreviewAudio({ src, title })` unchanged props.
- `lib/audio-state.ts` (built by T04): `isAudioUnavailable(el: { error, networkState } | null) → boolean`,
  `NETWORK_NO_SOURCE = 3`. Pure, no React. Used by `components/app/beat-preview-audio.tsx`.
- `lib/recommendations/feed.ts` (T03): `fallbackWhere(userId, excludedIds)`; fallback pages carry a cursor;
  a strict chain that runs out continues into fallback pages.
- Browser checks: Playwright is installed at `C:/Users/premi/AppData/Local/Temp/claude/s/135813275028/scratchpad/pw`
  (Chromium in `%LOCALAPPDATA%\ms-playwright`). `next start` needs AUTH_TRUST_HOST, APP_URL and both
  STRIPE_CONNECT_*_WEBHOOK_SECRET: set dummy values in the shell only, never in a file.
- `lib/feed-deep-link.ts` (T02): `FeedMountGuard`, `createFeedMountGuard`, `claimRestore`, `noteRestoredTag`,
  `claimTagChange`, `noteTagClearedByOpen` (openBeat calls it before clearing the tag), `shouldPersistFeedSession`.
  One guard per shell mount in a ref; persist waits for `feedInitialized`.
