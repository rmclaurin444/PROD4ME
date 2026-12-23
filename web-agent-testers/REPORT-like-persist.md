# PROD4ME — Like/save persistence QA

Site: `http://localhost:3100` · 23 Dec 2026 · WAT personas `arjun` (Galaxy S24 / Chromium) and `nadia` (Desktop Chrome).

## Bug + root causes

- **Reported:** liking a beat was not remembered after leaving/reloading.
- **Cause 1:** `AppShell` initialized `liked` (and `saved`) as empty arrays and never rehydrated the user's persisted `LIKE`/`SAVE` EngagementEvent rows.
- **Cause 2:** a fast reload/exit could interrupt the fire-and-forget `POST /api/events`; UI was optimistic but the server had no event to hydrate from. Cached feed sessions also kept stale `likes` counts.
- **Fix:** server queries hydrate `initialLiked` / `initialSaved` plus authoritative `initialLikeCounts` / `initialSavedCounts`; `usePersistedReactions` keeps optimistic reactions in a localStorage journal, replays pending POST/DELETE idempotently on next mount, and reconciles counters from API responses. API now returns `likes`/`saves` and supports `DELETE { type: 'SAVE' }` for un-saving.

## Tester result (after fix)

- `arjun` mobile: **PASS** — `Velvet Vice #461` liked 0→1; `wat goto /` reload showed `Like beat, 1` with filled heart; unlike + reload showed `Like beat, 0`. Save/unsave also survived reload. Fresh session re-check could not re-find the chosen beat (feed reshuffled) and reported honestly.
- `nadia` desktop: **PASS** — Like/Unlike and Save/Unsave survived reload with correct counts; fresh signed-in session also showed `Like beat, 1` and `Save beat, 0`.

## Paths saved

- `web-agent-testers/traces/arjun-like-persist-ok-reload.trace.json` + `.spec.ts`
- `web-agent-testers/traces/arjun-like-persist-ok-fresh.trace.json` + `.spec.ts`
- `web-agent-testers/traces/nadia-like-persist-ok-reload.trace.json` + `.spec.ts`
- `web-agent-testers/traces/nadia-like-persist-ok-fresh.trace.json` + `.spec.ts`
