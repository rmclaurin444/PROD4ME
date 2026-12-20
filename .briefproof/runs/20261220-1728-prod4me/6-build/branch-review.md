# Branch review: 8949315..710a10c (T01, T03, T04, T02)

`npx tsc --noEmit` passes; ESLint 0 errors on changed source; email-provider, deep-link and beat-preview-audio tests 41/41. feed.test.ts not run (needs a database); T03 checked by reading.

BLOCKING:
none

Interactions checked (app-shell.tsx): the Strict Mode re-run can't leave the feed unloaded; a restored tag doesn't reload; openBeat clears the tag without reload or return-feed restore; persist waits for feedInitialized; fallback pages + client dedupe avoid showing a deep-linked beat twice; removing the own-library last resort matches the spec.
Security: no key in logs or errors; fallback only for Resend, outside production, after a sender refusal, once; cursor ids regex-checked and parameterized; deep-link id encoded.

LATER:
- T04: NETWORK_NO_SOURCE can be momentary at load start; a click-driven src change could briefly show a false "Preview unavailable" (with preload=metadata, onCanPlay may not clear it). `el.error != null` alone may suffice. `failed` not reset on src change (pre-existing).
- T01: senderRejection matches text only, statusCode unused; dev warning names the refused domain, not the full EMAIL_FROM; production hint names RESEND_API_KEY; domain from the provider message not address-stripped.
- T03: fallbackPage reads the whole pool each page; the chain stops past 300 delivered ids; capped cursor could re-serve early beats (client dedupe hides).
- T02: a deep link from a restored tag feed keeps that feed's beats with no tag set until refresh.
- feed.test.ts fixed fixture usernames break later runs after a failed cleanup (pre-existing).
