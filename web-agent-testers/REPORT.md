# PROD4ME — Profile customization and profile features

Site: `http://localhost:3100` (local Next.js dev server, local Postgres, local MinIO) · 21 December 2026 · 7 personas across Chromium, Firefox and WebKit:

| persona | engine / device | role in this run |
|---|---|---|
| `nadia` | Chromium / Desktop Chrome | producer owner, full edit + validation + visitor + username |
| `paul` | WebKit / Desktop Safari, dark, keyboard only | artist owner, keyboard-only edit + visitor |
| `ines` | Firefox / Desktop Firefox | producer owner, visitor deep-link + social + edit |
| `tom` | WebKit / iPhone SE 320x568, dark | artist owner, small mobile edit + visitor |
| `amelie` | Chromium / Pixel 7, dark | producer owner, dark mobile visitor + custom theme + media |
| `lena` | WebKit / iPhone 15 Pro Max, reduced motion | artist owner, reduced motion + custom theme + crop |
| `arjun` | Chromium / Galaxy S24, increased contrast | producer owner, errors/bad uploads + empty target + high contrast |

Previous For You feed report kept as `web-agent-testers/REPORT-feed.md`; old run artifacts archived under `web-agent-testers/runs-feed/`, `run-feed/`, `signin-feed/`, `report-feed/`.

## Setup / safety

- `DATABASE_URL` local Postgres `localhost:5433/prod4me`. R2 env overridden for the test server to local MinIO `localhost:9000`, buckets `prod4me-private` and `prod4me-public`, public URL `http://localhost:9000/prod4me-public`. `RESEND_API_KEY` blank for the test server. No production storage or email touched.
- Created 14 dedicated local accounts (one owner + one visitor target per persona) through `web-agent-testers/diagnostics/profile-setup.mjs`; emails use `@example.com`, verified, password stored only in gitignored `web-agent-testers/accounts.env` as env references in `accounts.json`.
- Seeded test data: producer owners/targets with beats and playlists; `watt_ines` and others with a playlist; each target initially has 35 followers and 4 following; target avatar/banner uploaded to local MinIO; owner accounts start with bio/theme but no avatar/banner.
- Fixtures generated in `web-agent-testers/fixtures/`: `avatar-square.png`, `avatar-replacement.png`, `avatar-wide.png`, `banner-wide.png`, `banner-replacement.png`, `oversize-avatar.png` (7.9 MB), `not-an-image.txt`.
- Added `## Profile customization and profile features` to `web-agent-testers/brief.md`.
- No app source, schema or production data changed. Test accounts were restored with `profile-setup.mjs` after replays.
- API/storage/security diagnostic harness: `web-agent-testers/diagnostics/profile-diagnostics.mjs` → `web-agent-testers/diagnostics/profile-results.json` (24 checks: 23 pass, 1 fail — visitor theme accent; see Problem 1).
- Replay: 30 new traces/specs compiled; `wat compile --check` on the 30 new traces reports `30 test(s) match their trace`. Old feed traces report stale from the previous round (not part of this run). Replaying the 30 new specs locally with `--workers=1 --timeout=60000`, one persona at a time with fresh setup and cleared login rate limits: **15 passed, 15 failed**. Failures are replay/compiler issues, not new app regressions: 3 strict-mode locator collisions (bio preview + textarea both match), 2 save-then-instant-navigation races, 1 brittle search-result index, 2 focus-order/tab-count assumptions, 2 pre-followed state assumptions, 4 login-link navigation interruptions, 1 unfollow timing, etc. Details per spec below. Testers' live paths all completed in `runs/<persona>/report.md`.

## Problems (most serious first)

1. **Custom theme colors and chosen preset reset to acid defaults after reload; visitor profiles ignore the saved theme entirely** — Saved custom accent/background/text colors (with a chosen preset) appear immediately but after reload and reopening Edit Profile the theme is back to default acid `#D6FF4B` / `#101010` / `#f7f7f2`. Seen by nadia, paul, amelie and lena on desktop Chrome, Safari keyboard, Pixel 7 and iPhone 15 Pro Max. Preset-only saves (e.g. coral from ines/lena) did survive; custom JSON does not. Separately, diagnostics confirmed target stored/API theme `coral` but visitor profile rendered the Producer badge in acid `rgb(214, 255, 75)` instead of coral `rgb(255, 127, 102)`. Evidence: `runs/nadia/052.png`, `054.png`, `056.png`; `runs/amelie/110.png`, `113.png`, `115.png`, `117.png`; `runs/paul/321.png`, `855.png`; `runs/lena/025.png`, `028.png`, `040.png`, `056.png`; `diagnostics/profile-results.json` check `visitor profile uses the owner saved theme accent` (FAIL). Root cause visible in `components/app/app-shell.tsx`: initial theme lookup only matches preset ids and viewed profiles pass `themes[0]`. Confidence: sure.

2. **Message on a viewed profile sends signed-in producer accounts to the Producer Dashboard instead of a conversation** — On `/?user=watt_<persona>` clicking Message navigated to `/` and showed the producer dashboard (payouts/offers), with no conversation or recipient. Seen by nadia, ines, amelie, arjun (all PRODUCER owners); paul and tom (ARTIST owners) did get an empty conversation, so the failure is role-dependent. Evidence: `runs/ines/068.png`, `069.png`; `runs/amelie/064.png`, `065.png`, `066.png`; `runs/nadia/122.png`; `runs/arjun/079.png`, `081.png`. Confidence: sure.

3. **Opening your own profile via `/?user=<own username>` shows the visitor version (Follow + Message, no Edit Profile)** — Signed in as the owner, `/?user=watp_<persona>` shows Follow/Message and follower counts, no Edit Profile; the owner view only appears via the nav Profile button at `/` and has no durable URL. Seen by nadia, paul, lena, arjun across desktop Chrome, Safari keyboard, iPhone and Galaxy. Evidence: `runs/paul/819.png`; `runs/lena/018.png`, `019.png`; `runs/arjun/091.png`, `098.png`; `runs/nadia/145.png`. Confidence: sure (may be an intentional `?user=` public-view choice, but it conflicts with owner expectations in the brief).

4. **Newly saved avatar/banner appears stale or broken (404) until a full reload** — After saving cropped avatar/banner, the own profile keeps old initials/avatar or a blank banner and logs `HTTP 404 .../banners/<user>/<uuid>.webp` (banner key rendered as a relative path). After a reload both images appear correctly. Seen by nadia, tom, amelie, lena. Evidence: `runs/nadia/052.png` (blank) vs `054.png` (after reload); `runs/tom/030.png` vs `032.png`; `runs/amelie/145.png` vs `147.png`; `runs/lena/105.png`, `106.png` vs `109.png`. Confidence: sure; media persistence itself works.

5. **Invalid and oversized uploads are not handled in the UI** — `not-an-image.txt` as avatar opens a blank black "Crop profile picture" dialog with no error; "Use this crop" does nothing and stays open (nadia, amelie, arjun). Oversized 7.9 MB `oversize-avatar.png` preview turns grey (nadia) or saves silently with no error then reverts to initials `AO` after reload (arjun). The server API correctly rejects unsupported content type and >5 MB with 400 (diagnostics PASS), so the client/crop/save error path is at fault. Evidence: `runs/nadia/080.png`, `082.png`, `085.png`; `runs/amelie/133.png`, `135.png`; `runs/arjun/042.png`, `047.png`, `049.png`, `053.png`, `055.png`. Confidence: sure.

6. **Public profile Playlists tab always says "No playlists yet." even when the producer owns a seeded playlist** — Visitor view of `watt_nadia`, `watt_ines`, `watt_tom` shows the empty state while the same account's own profile has a playlist that lists and expands correctly. Seen by nadia, ines, tom. Evidence: `runs/nadia/098.png`; `runs/ines/025.png`; `runs/tom/041.png`; setup confirms seeded playlists exist (`getProducerPlaylists`/DB). Confidence: sure.

7. **Dialogs fail keyboard focus handling and cannot be closed with Escape** — Edit Profile, crop dialog and Followers/Following list do not move focus into the dialog, do not trap focus, and let Tab walk controls behind the overlay; focus returns/starts lost after save, sign-in, or closing a list. Avatar/banner file-picker labels are skipped by Tab and cannot be opened by keyboard; once a crop dialog is open, its Zoom/Use this crop/Cancel are unreachable by keyboard. Escape does not close Edit Profile or list modals; Edit Profile has X but no Cancel button; on small screens the followers list's X scrolls off the top with no bottom close control. Seen by paul (keyboard), nadia, amelie, lena, arjun, tom. Evidence: `runs/paul/308.png`, `315.png`, `911.png`, `422.png`; `runs/lena/057.png`; `runs/arjun/070.png`, `071.png`; `runs/amelie/088.png`, `091.png`, `096.png`, `097.png`; `runs/tom/042.png`, `043.png`. Confidence: sure.

8. **Phone widths and 200% zoom overflow horizontally** — At 320 px the Edit Profile modal scrolls sideways 38 px and clips "Save changes"; own profile content is 327 px wide and clips the header pill and "Link Your Music"; at 360 px profile content is 382 px wide. At 200% zoom on mobile visitor profiles, content scrolls sideways and bottom-nav labels overlap; beat delete buttons are cut off. Seen by tom (iPhone SE), arjun (Galaxy S24), lena (iPhone 15 Pro Max). Paul's desktop 200% zoom checks on own profile/Edit Profile passed, so this is viewport/mobile-specific. Evidence: `runs/tom/012.png`, `014.png`, `015.png`, `010.png`, `032.png`, `059.png`; `runs/arjun/016.png`, `037.png`, `101.png`; `runs/lena/082.png`. Confidence: sure.

9. **Tap targets under 24x24 px and weak control accessibility** — Measured across personas: header "Search people" 9.6x24 to 18x24 px; follower/following count buttons 74.7–84 x 20–21 px; crop Zoom slider 16–20 px high; beat Delete 47x21.5–22 px; Settings Close 20x20; Inbox "Back to conversations" 20x20; Terms/Privacy links 20 px high; "1 followers" pluralisation. Settings username save tick has no accessible name; custom accent color input has no visible focus ring and its wheel is not operable from the keyboard/screen list; native color hex values clip (`#0715`, `#edfff`); beat-card buttons have no visible focus ring; `/explore` Tab skips Log in and Sign up. Contrast checks in dark mode passed (8.32–21:1). Seen by all mobile personas plus paul/nadia/ines. Evidence: `runs/tom/011.png`, `023.png`, `038.png`; `runs/arjun/035.png`, `036.png`, `031.png`, `043.png`; `runs/amelie/027.png`, `028.png`, `071.png`, `076.png`, `128.png`; `runs/paul/640.png`, `667.png`, `911.png`, `321.png`; `runs/nadia/134.png`, `135.png`, `018.png`; `runs/ines/040.png`, `093.png`, `013.png`. Confidence: sure.

10. **Profile URL transitions flash Discover, lose Back context, and have no not-found state; username rename stays stale until reload** — Deep-linking `/?user=watt_ines` first shows the signed-in Discover feed/loading skeleton for 5+ seconds (and a hydration mismatch on reload before the profile appears); a non-existent username (`doesnotexist_wat`) silently shows Discover with no "not found" message; opening a beat from a viewed profile goes to `/` and browser Back returns to the beat, not the profile. After username rename nadia saw Settings accept `watp_nadia_x`, but sidebar/profile kept `watp_nadia` until reload, and the old `/?user=watp_nadia` falls back to Discover with an HTTP 404 rather than a clear not-found state. Seen by ines, lena, nadia, amelie. Evidence: `runs/ines/017.png`, `020.png`, `102.png`, `030.png`, `032.png`, `034.png`; `runs/lena/086.png`, `087.png`, `107.png`, `108.png`; `runs/nadia/141.png`–`147.png`; `runs/amelie/031.png`. Confidence: sure on observations; feed flash may be intended SPA loading, but the missing not-found message and stale rename are clear gaps.

11. **Bio validation is clear but error handling is sticky/noisy; Reset to Default is partial** — 501-character bio shows "Bio is too long (max 500 characters)" and keeps old bio, but the error remains after fixing the bio and logs an HTTP 400 console error (arjun). Reset to Default resets theme/banner preview to acid defaults while leaving other draft fields unchanged (nadia); confirm intended scope. Evidence: `runs/arjun/022.png`, `024.png`, `025.png`; `runs/nadia` validation path. Confidence: sure observed; reset behavior may be intentional.

12. **Initials/fallback avatars request missing storage keys; fallback rendering clips names** — Follower/following rows for seeded users log `HTTP 404 http://localhost:9000/prod4me-public/JG`, `/NS`, `/MK`, `/TT`; initials fall back into the circle but clip long names. Edit Profile live preview briefly shows a blank white avatar, and uploaded avatar alt text in the preview is `ht` instead of a meaningful label. Seen by ines, lena, amelie, arjun, tom. Evidence: `runs/ines/058.png`, `064.png`; `runs/lena/083.png`, `110.png`; `runs/amelie/034.png`, `046.png`, `099.png`; `runs/tom/042.png`. Confidence: sure observed; likely seeded avatar shorthand data/local storage mismatch rather than profile code.

13. **CSP and console noise on every profile screen (dev server)** — Repeated CSP `style-src` warnings/refusals (enforced and Report-Only), blocked Unsplash default banner (`images.unsplash.com`, SSL/peer certificate/refused), failed external storage requests, and Next.js dev "1 error" badge overlapping bottom nav. Seen by all 7 personas; likely dev-server noise, but the brief requires no console errors on profile features. Evidence: `runs/tom/010.png`, `030.png`; `runs/lena/018.png`, `034.png`, `092.png`; `runs/paul` console lists. Confidence: sure observed; production impact needs a production-build check.

## What worked well

- Bio edits (including emoji/unicode and exact 500 characters) save and persist; 501 is rejected with a clear message; X discard works; preset-only theme selections save; username validation/rejection and valid rename persist in the database after reload.
- Valid PNG avatar/banner crop dialogs (zoom, cancel, Use this crop) work, saved media appears on the public profile after reload, and replaced local objects are deleted (diagnostics: old key 404, new key 200). Server API/storage/security checks pass 23/24: unauthenticated PATCH 401, bio/theme/upload validation, cross-user upload-key rejection, nonexistent key rejection, self-follow 400, no private fields in public profile API.
- Follow/unfollow toggles Follow↔Following, updates counts 35↔36 and persists after reload; Followers/Following modals show rows, LOAD MORE appends past 30, rows open profiles, and Close works; artist accounts' Message opens an empty conversation; empty producer states; reduced motion checks all passed; dark-mode contrast checks passed.

## Fix round — 22 December 2026

All findings from this profile round were addressed one at a time. Original findings above are kept as recorded.

| Original finding | Status | Fix / regression evidence |
|---|---|---|
| 1. Theme persistence + visitor theme | **Fixed** | `resolveTheme()` handles presets/custom JSON/fallback; own profile uses it on load; viewed profiles use owner theme. Nadia/Amelie/Lena custom colors survive reload; visitor coral accent renders `rgb(255, 127, 102)`; diagnostics PASS. |
| 2. Producer Message → dashboard | **Fixed** | Message now scrolls to `conversation-thread` with late-layout re-alignment; Nadia/Amelie producer composer visible on screen/above mobile nav; Tom artist composer visible. |
| 3. Own `/?user=` shown as visitor | **Fixed** | `fetchProfile` recognizes own user id and opens owner Profile view. Checked for producer/artist owners across personas: Edit Profile shown, Follow/Message absent. |
| 4. Post-save avatar/banner stale + 404 | **Fixed** | Edit Profile passes local blob URLs on save; own profile uses local avatar/banner state. Regression: blob preview immediately, no storage 404s, reload URLs return 200. |
| 5. Bad/oversize upload handling | **Fixed** | Client validates MIME, 5MB size, decodability before crop; errors shown without opening crop dialog. Tested txt/7.9MB on Nadia + Arjun. |
| 6. Visitor Playlists empty | **Fixed** | `GET /api/users/[username]` returns shaped playlists for producers; client stores/passes them. Nadia/Ines/Tom/Amelie visitor playlists visible; empty target still shows empty state. |
| 7. Dialog focus/Escape/keyboard pickers | **Fixed** | New `use-dialog-focus` stack hook + dialog roles/traps/Escape/restore; Edit Profile has Cancel and focusable file-picker buttons; Followers modal header stays visible. Paul WebKit keyboard test passes incl. file chooser. |
| 8. Mobile/200% zoom overflow | **Fixed** | Responsive header, profile action rows/tabs, edit modal grid/padding/footer, mobile nav wrapping, beat delete badge. Tom 320, Arjun 360, Amelie 412, Lena 430: document width = viewport; modal client width = scroll width. |
| 9. Small targets/accessibility | **Fixed** | Search, follower counts, Zoom slider, Delete beat, settings close, username save name, legal links, inbox Back ≥24px; accent color input visible/focusable with rings; beat tile inset focus ring. Regression measures pass. |
| 10. Loading/not-found/Back/rename state | **Fixed** | Deep links initialize profile loading (no Discover flash); 404/errors render clear not-found + Back; opening a beat from profile pushes history so Back restores profile; settings rename calls `router.refresh()` for immediate sidebar/update. Ines/Nadia flows pass. |
| 11. Bio error sticky + Reset to Default | **Fixed** | Bio >500 rejected client-side (0 PATCH), error clears on edit/theme/file change; Reset restores saved bio/avatar/banner, clears pending crops/temp files, theme acid. Regression payload verified. |
| 12. Avatar fallback 404s + initials overflow | **Fixed** | `avatarUrl()` rejects non-storage keys (`JG`, `MK`…), `Avatar` renders `getInitials`, Edit Profile receives `avatarText`. Followers rows show initials with 0 broken requests; edit preview alt/initials are `TO`. |
| 13. CSP / console noise | **Fixed** | Production build found real issues: style-src nonce disabled `'unsafe-inline'`; WebKit errored on Report-Only without `report-to`; external Unsplash banner blocked. Removed style nonce, added `report-to` + `Reporting-Endpoints` + `/api/csp-report`, switched default banner to local `/default-banner.svg`. Chromium + WebKit production audit: 0 console/CSP/page errors, 0 HTTP ≥400. |
| Minor: `/explore` Tab links + mobile composer under nav | **Fixed** | Guest header links get `tabIndex={0}` (WebKit reaches Explore home/Log in/Sign up); Thread adds `conversation-thread` target + mobile min-height; Message scroll no longer lands composer under bottom nav. |

Final regression evidence:
- `web-agent-testers/diagnostics/profile-regression-results.json`: **27/27 checks passed** across nadia (Chromium), paul (WebKit keyboard), ines (Firefox), tom (WebKit 320), amelie (Chromium mobile dark), lena (WebKit 430 reduced motion), arjun (Chromium 360).
- `web-agent-testers/diagnostics/profile-results.json`: **24/24 API/storage/security checks passed**.
- Production build `next build` succeeded; `scripts/check-csp.ts` passed; Chromium + WebKit production console/network audit clean.
- Local dev server left running for review at `http://localhost:3100` (local Postgres/MinIO, Resend blank). Test accounts restored after regression.

## Tests

Replay status from local sequential runs (`--workers=1 --timeout=60000`, fresh test setup before each persona). Known bug checks are encoded in each spec.

- `web-agent-testers/tests/amelie-profile-amelie-customize.spec.ts` — own profile bio/theme/custom colors/Escape/discard/save/reload; PASS; known bug checks: s16-targetSize-2, s42-visible-1 (theme revert).
- `web-agent-testers/tests/amelie-profile-amelie-media.spec.ts` — crop avatar/banner, bad file, save/reload; PASS; known bug checks: s18-targetSize-1, s22-notVisible-1.
- `web-agent-testers/tests/amelie-profile-amelie-sign-in.spec.ts` — sign in + Settings; PASS; no known bug checks.
- `web-agent-testers/tests/amelie-profile-amelie-visitor.spec.ts` — visitor follow/unfollow, lists, message, contrast; FAIL (unfollow timing); known bug checks: s16-targetSize-6, s16-targetSize-7, s41-targetSize-3.
- `web-agent-testers/tests/arjun-profile-arjun-bad-uploads.spec.ts` — bad/oversize uploads, own profile URL; PASS; known bug checks: s9-targetSize-1, s9-targetSize-2, s9-zoom-3, s11-notVisible-1, s11-targetSize-2, s17-notVisible-1, s17-visible-2.
- `web-agent-testers/tests/arjun-profile-arjun-edit-validation.spec.ts` — 501 bio, short bio, coral theme, reload; FAIL (strict locator); known bug check: s18-targetSize-2.
- `web-agent-testers/tests/arjun-profile-arjun-sign-in.spec.ts` — sign in; PASS; no known bug checks.
- `web-agent-testers/tests/arjun-profile-arjun-visitor-follow.spec.ts` — empty target, follow/unfollow, lists, message; FAIL (unfollow timing); no known bug checks.
- `web-agent-testers/tests/ines-profile-ines-deep-link.spec.ts` — deep link, tabs/playlist, beat, Back; PASS; no known bug checks.
- `web-agent-testers/tests/ines-profile-ines-edge-not-found.spec.ts` — missing username + rapid switch; PASS; known bug check: s9-visible-1.
- `web-agent-testers/tests/ines-profile-ines-own-edit.spec.ts` — own profile edit cancel/save/reload; FAIL (strict locator); no known bug checks.
- `web-agent-testers/tests/ines-profile-ines-sign-in.spec.ts` — sign in; PASS; no known bug checks.
- `web-agent-testers/tests/ines-profile-ines-social.spec.ts` — search, follow/unfollow, lists, LOAD MORE, message; FAIL (search index); known bug check: s10-targetSize-3.
- `web-agent-testers/tests/lena-profile-lena-edit-theme.spec.ts` — theme/custom colors, reload, reduced motion; FAIL (login nav race); known bug check: s30-visible-1.
- `web-agent-testers/tests/lena-profile-lena-media-crop.spec.ts` — avatar/banner crop, motion/size; FAIL (login nav race); known bug check: s16-targetSize-1.
- `web-agent-testers/tests/lena-profile-lena-sign-in.spec.ts` — sign in; FAIL (login nav race); no known bug checks.
- `web-agent-testers/tests/lena-profile-lena-visitor.spec.ts` — visitor follow/lists/zoom/motion; FAIL (login nav race); known bug checks: s14-targetSize-5, s14-targetSize-6, s21-zoom-2.
- `web-agent-testers/tests/nadia-profile-nadia-customize.spec.ts` — full edit/crop/save/reload/playlists; FAIL (save+reload race); known bug check: s49-visible-1.
- `web-agent-testers/tests/nadia-profile-nadia-sign-in.spec.ts` — sign in; PASS; no known bug checks.
- `web-agent-testers/tests/nadia-profile-nadia-username.spec.ts` — invalid/taken/valid username, new/old URL; PASS; known bug checks: s9-accessibleName-1, s9-targetSize-2, s18-visible-2, s19-notVisible-2.
- `web-agent-testers/tests/nadia-profile-nadia-validation.spec.ts` — 501 bio, reset, cancel, bad uploads; PASS; no known bug checks.
- `web-agent-testers/tests/nadia-profile-nadia-visitor.spec.ts` — visitor playlists, follow/unfollow, lists, message; PASS; known bug checks: s11-notVisible-1, s13-targetSize-2, s28-visible-1.
- `web-agent-testers/tests/paul-profile-paul-edit-profile.spec.ts` — keyboard edit, focus, file picker; FAIL (strict locator); known bug checks: s18-focused-1, s18-focused-2, s46-focused-1, s53-focused-1.
- `web-agent-testers/tests/paul-profile-paul-follow-unfollow.spec.ts` — keyboard follow/unfollow; FAIL (focus order); known bug checks: s18-focused-1, s18-focused-2.
- `web-agent-testers/tests/paul-profile-paul-lists-message.spec.ts` — keyboard follower/following lists + message; FAIL (focus order); known bug checks: s18-focused-1, s18-focused-2, s48-targetSize-2, s49-focused-1, s69-focused-2, s69-targetSize-3.
- `web-agent-testers/tests/paul-profile-paul-sign-in.spec.ts` — keyboard sign-in; PASS; known bug checks: s18-focused-1, s18-focused-2.
- `web-agent-testers/tests/tom-profile-tom-a11y.spec.ts` — mobile target/zoom checks; FAIL (starts pre-followed); known bug check: s8-zoom-3.
- `web-agent-testers/tests/tom-profile-tom-edit.spec.ts` — small mobile edit/crop/save/reload; FAIL (save+reload race); known bug checks: s7-targetSize-2, s18-targetSize-1, s26-targetSize-2.
- `web-agent-testers/tests/tom-profile-tom-sign-in.spec.ts` — sign in; PASS; no known bug checks.
- `web-agent-testers/tests/tom-profile-tom-visitor.spec.ts` — mobile visitor follow/lists/message; PASS; known bug checks: s7-targetSize-2, s16-targetSize-1.

Replay command used on this machine (project has only a stub `@playwright/test` package; install `@playwright/test` + Playwright browsers before standard `npx playwright test` replay):

```bash
BASE_URL=http://localhost:3100 node --env-file=web-agent-testers/accounts.env \
  "C:/Users/premi/.web-agent-testers/node_modules/playwright/cli.js" \
  test web-agent-testers/tests/<persona>-profile-*.spec.ts --workers=1 --timeout=60000
```
