# T02 · Deep link survives a saved session under Strict Mode (R02 of this run = base R24, R25)

Goal: spec §2. In the dev server (React Strict Mode), `/?open=beat&id=X` in a tab
that already has a saved feed session shows X. "Open in app to buy" from a beat's
page shows that beat after the user has browsed the feed in the same tab. The
production build stays correct.

Owns (nothing else):
- `components/app/app-shell.tsx`: the mount, restore, persist and deep-link
  effects only
- `lib/feed-deep-link.ts`
- `scripts/deep-link.test.ts`

Method: reproduce first. Use the superpowers systematic-debugging approach: run the
dev server, use a headless Playwright browser from `%LOCALAPPDATA%\ms-playwright`
or `npx playwright`, installed into a temp folder only, and record the order of
restore, persist and deep link. Then fix the cause. Likely cause: the persist
effect writes the unrestored state before the Strict Mode re-run of restore, or
restore re-applies the index after the deep link.

Acceptance:
1. Pure ordering helpers live in `lib/feed-deep-link.ts`, with no React import.
   New cases in `scripts/deep-link.test.ts` reproduce the double-run order and fail
   on the old logic. They pass now.
2. Persist writes nothing before `feedInitialized`. Restore's side effects run once
   per shell mount. A deep link that has been applied is not overridden by a later
   restore or load.
3. Browser check, dev server (`pnpm dev -p 3102`) and production build
   (`pnpm build && pnpm start -p 3102`, with the dummy env values from the README
   if needed), signed in as `artist@test.com` from the seed:
   - Browse a few beats, then open `/?open=beat&id=<another beat>` in the same tab.
     That beat shows.
   - Browse, go to `/beats/<id>`, press "Open in app to buy". The same beat shows.
   - Repeat each 3 times in each mode.
   - Without a deep link, a reload in the same tab still restores the saved beat
     and index.
4. Use your own database: `DATABASE_URL=postgresql://postgres:postgres@localhost:5433/prod4me_t02`,
   migrated and seeded (see interfaces.md). Drop it when done. Never use `prod4me`.
5. `npx tsc --noEmit` and `node --test scripts/deep-link.test.ts` pass. Stop every
   server you start, by its PID.
