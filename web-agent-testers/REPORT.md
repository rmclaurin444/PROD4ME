# PROD4ME web-agent test report — commerce flows

Site: `http://localhost:3000` · Date: 2026-12-24
Personas: **tom** (iPhone SE, WebKit), **arjun** (Galaxy S24, Chromium), **paul** (Desktop Safari, keyboard-only), **lena** (iPhone 15 Pro Max, reduced motion).

## Problems found + fixes

1. **Pay with card failed with HTTP 502 / "Could not start checkout" — tom, arjun, lena.**
   - Root cause: `app/api/checkout/route.ts` set Checkout `expires_at` to exactly `now + 24h`; Stripe rejects boundary timestamps (`expires_at must be less than 24 hours from creation`).
   - Fix: use 23h55m maximum (5-minute margin), still capped by offer expiry and floored at 30 minutes.
   - Recheck PASS: Stripe embedded checkout form loaded on iPhone SE, Galaxy S24, iPhone 15 Pro Max and Desktop Safari for $19 non-exclusive and $49 exclusive; no error/502. No card details entered or payment submitted.

2. **Purchase modal did not take or trap focus, Escape did not close — paul.**
   - Fix: wired `useDialogFocus` into `PurchaseModal` (focus moves inside on open, Tab/Shift+Tab cycle inside, Escape closes, focus returns to trigger). Also fixed non-tabbable status focus so Tab wraps inside rather than escaping to background.
   - Recheck PASS: BUY NOW → focus Close → Tab cycle license/Pay/Make offer; Escape closes; focus returns BUY NOW. Free claim focus lands on "Added to your library." then wraps to Close.

3. **Stale checkout error remained after switching to offer mode — arjun.**
   - Fix: mode switches clear `errorText`; payment SDK cleared on offer switch.
   - Recheck PASS: Buy ↔ Offer switching works; Exclusive $49 offer submission returned 48h confirmation.

4. **Native `<audio controls>` trapped keyboard Tab on beat detail pages — paul.**
   - Fix: replaced native controls with custom accessible Play/Pause + Seek range/time player; no shadow-DOM focus trap.
   - Recheck PASS: paid and free beat pages Tab through Back to Explore → Play preview → Seek → Open in app to buy.

5. **Beat detail links unreachable by Safari keyboard Tab — paul.**
   - Fix: explicit `tabIndex={0}` on "Back to Explore" and "Open in app to buy" links.
   - Recheck PASS.

6. **Disabled BUY NOW / MAKE OFFER looked enabled — lena.**
   - Fix: clearer dimmed disabled styling; note remains visible and unclipped. Recheck PASS.

7. **Free claim flow** — paul verified GET FREE → Get Free claims, "Added to your library." shows, card shows IN LIBRARY, no payment fields; Escape closes with focus fallback to Beat feed region (now with focus outline).

8. **Preexisting/known local-data notes:** CSP style-src report-only console errors; local seed audio/artwork 404s for some beats (`Preview unavailable` / broken cover) because local R2 objects are missing. Not commerce code failures.

## Verified working

- Mobile feed BUY NOW and MAKE OFFER visible, first-tap responsive, open correct modals (tom/arjun/lena).
- Offers: mobile and keyboard offer submit succeeds with amount/message and 48h confirmation (tom, arjun, lena, paul).
- Embedded Stripe Checkout form initializes: $19 non-exclusive, $49 exclusive, on iPhone/Android/desktop WebKit/Chromium; no payment submitted.
- Free beat claim works; modal focus trap/Escape/restore works; beat page keyboard order fixed.
- Disabled-payments beat shows note and clearly disabled buttons.

## Reports

`web-agent-testers/runs/{tom,arjun,paul,lena}/report.md`

## Checks

- `pnpm exec tsc --noEmit` pass
- `pnpm test` — 68 passed
- `pnpm build` pending final run
