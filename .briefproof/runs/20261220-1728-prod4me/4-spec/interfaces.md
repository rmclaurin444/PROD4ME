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
