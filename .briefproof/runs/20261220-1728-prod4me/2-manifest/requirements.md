# Requirements · prod4me

Each line is quoted from the brief, never paraphrased. A requirement leaves this list only with your own words saying why.
The last column is where the acceptance check found it and what it saw; Briefproof watches those files and warns when they change.

4 in scope · 0 set aside · updated 2026-12-21T02:51:34.780Z

| # | Quote | Status | Evidence |
|---|---|---|---|
| R01 | fix R12 email send | done | lib/email.ts, app/api/auth/resend-verification/route.ts, components/app/app-shell.tsx, scripts/check-email.ts, scripts/email-provider.test.ts · one click "Resend email" → 200 emailSent:true; Resend record to delivered@resend.dev from noreply@prod4me.com, last_event=delivered |
| R02 | R24/R25 dev deep link | done | components/app/app-shell.tsx, lib/feed-deep-link.ts, app/beats/[id]/page.tsx, scripts/deep-link.test.ts · in a browsed tab with saved session, /?open=beat and "Open in app to buy" showed the exact beat, dev (Strict) and prod |
| R03 | R32 feed paging | done | lib/recommendations/feed.ts, components/app/app-shell.tsx, scripts/feed.test.ts · dev and prod: /api/feed then cursor pages; Next walked 29 distinct beats, disabled at feed end |
| R04 | R53 beat-page preview message | done | components/app/beat-preview-audio.tsx, lib/audio-state.ts, app/beats/[id]/page.tsx, scripts/beat-preview-audio.test.ts · missing audio → beat page shows "Preview unavailable" in dev and prod, guest and artist |
