# Stripe Integration — Embedded Payment Form

Embedded Checkout (`ui_mode: 'form'`) was integrated into the existing purchase
flow. This file is the single source of truth for remaining setup steps.

## Values to Replace

No placeholder values exist in the code — this was a migration of an existing
integration (Scenario A), so `mode`, `line_items` and `return_url` already hold
real values:

- `mode` — already `'payment'` (one-time license purchases). Change to
  `'subscription'` only if you start selling recurring plans (and then also add
  `payment_method_collection: 'always'` — it is intentionally omitted for
  one-time payments).
- `line_items[].price_data` — real values (price + product name come from the
  database at checkout time; no Stripe Price ID is used).
- `return_url` — real value: `${APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`.
  The `{CHECKOUT_SESSION_ID}` template is kept and expands automatically.

**Environment variables to confirm in production (Railway):** `STRIPE_SECRET_KEY`,
`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`. The
publishable key is new to the client side — the embedded form cannot load
without it. Test-mode keys are fine while testing.

**Files containing these parameters:**
- [app/api/checkout/route.ts](app/api/checkout/route.ts)
- [components/app/purchase-modal.tsx](components/app/purchase-modal.tsx)

## Configured Parameters

These parameters were configured in Checkout Studio and are already set
correctly.

**Files containing these parameters:**
- [app/api/checkout/route.ts](app/api/checkout/route.ts)

| Parameter | Value |
|-----------|-------|
| ui_mode | form |
| billing_address_collection | auto |
| phone_number_collection | { enabled: false } |
| automatic_tax | { enabled: false } |
| submit_type | auto |
| integration_identifier | custom_embedded_web_0001 |

Note: `payment_method_collection: 'always'` was configured in Checkout Studio
but applies only when `mode` is `'subscription'`; this integration uses
`mode: 'payment'`, so the parameter is intentionally omitted (the API rejects
it for one-time payments). Add it back if you ever switch to subscriptions.

**Preserved from the existing integration (real values, untouched):**
`mode`, `line_items` (dynamic `price_data`), `payment_intent_data`
(`receipt_email`, `transfer_data.destination` — Stripe Connect destination
charge — and `application_fee_amount`), `metadata`, `client_reference_id`,
`expires_at`, the `idempotencyKey`.

## API version

The server SDK (`stripe@23.2.0`) pins API version `2026-11-18.endive`, which is
later than the required `2026-03-25.dahlia` — no preview header is needed.
Stripe.js is loaded from `https://js.stripe.com/dahlia/stripe.js` in
[app/layout.tsx](app/layout.tsx) (CDN only, never bundled — PCI requirement).

## Setup steps

1. **Dependencies** — already installed (`stripe` server SDK, CDN Stripe.js —
   no client npm package).
2. **Environment variables** — see list above; restart the dev server after
   adding them locally (`.env.local`).
3. **Webhooks** — already in place from the previous integration, unchanged:
   `/api/webhooks/stripe` handles `checkout.session.completed` (plus the
   Connect endpoints). The `/checkout/success` page also self-heals by
   polling the session, so a missed webhook still finalizes the payment.
4. **Stripe CLI for local testing** — `stripe listen --forward-to localhost:3000/api/webhooks/stripe`

## How the flow works

1. Artist clicks **Pay with card** in the purchase modal.
2. `POST /api/checkout` validates the purchase, expires any open session for
   the same offer/beat, creates the Checkout Session (`ui_mode: 'form'`) and
   returns `{ client_secret, paymentId }` — no redirect URL.
3. The modal initializes `stripe.initCheckoutFormSdk({ clientSecret,
   appearance })` and mounts the Stripe-hosted payment form in an iframe.
4. On the form's `confirm` event, the SDK's `actions.confirm` processes the
   payment, and Stripe redirects the browser to
   `/checkout/success?session_id=…`.
5. `/checkout/success` polls `GET /api/checkout?session_id=…` until the
   webhook (or the self-healing poll) finalizes the license; the license then
   appears in the artist's library.

## Testing

Use test mode keys (`sk_test_…` / `pk_test_…`). Test card:

- `4242 4242 4242 4242` — any future date, any CVC, any postal code.
- `4000 0000 0000 9995` — insufficient funds (decline path).
- `4000 0025 0000 3155` — requires 3D Secure authentication.

While `STRIPE_SECRET_KEY` starts with `sk_test_`, the app shows its built-in
test-mode notice in the purchase modal. No real money moves.

## Next steps

- Set live keys on Railway when launching (the UI switches its notice off
  automatically once the secret key is no longer a test key).
- Fulfillment is automatic via `checkout.session.completed` — no manual step.
- If you add products/prices later, they flow through the same session
  creation (price data is computed from the database, so no Dashboard prices
  are needed unless you switch to static Price IDs).
- Track orders in Stripe Dashboard → Payments, and in the app's dev panel
  (payments/refund tooling already exists).

## Resources

- Support: https://support.stripe.com
- Docs: https://docs.stripe.com/mcp
