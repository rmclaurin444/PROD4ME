# PROD4ME

A TikTok-style vertical feed for discovering and selling beats. Producers upload tracks with artwork, BPM, key, and price; artists scroll a full-screen feed, preview waveforms, save beats, and negotiate offers.

> Originally generated as a clickable prototype in [v0.app](https://v0.app) (single hardcoded `app/page.tsx`, no backend). Since then it's been rebuilt into a real full-stack app: authentication, a Postgres-backed data model, direct-to-object-storage file uploads, and a real audio waveform.

## Features

- **Two fixed roles at signup** — Producer or Artist, chosen once and enforced everywhere (nav, feed actions, upload access)
- **Vertical beat feed** — full-bleed artwork, autoplay-muted audio, like/save/share/comment counters, tag filtering, wheel-to-advance
- **SoundCloud-style waveform** — real per-track amplitude bars computed client-side from the audio file, click/drag to seek, with an on-demand fallback for beats that predate stored waveform data
- **Beat upload pipeline** — drag-and-drop audio + artwork (or pick from gradient presets), tag autocomplete, direct browser → object storage upload (audio/artwork bytes never pass through the Next.js server)
- **Artist genre interests** — up to 6 free-form genres picked at signup; the Discover feed reorders (never filters) to surface beats whose tags match the artist's genres
- **Producer/Artist profiles** — editable bio, banner, theme; artists can link finished tracks back to a beat they licensed
- **Offer/negotiation UI, inbox, comments** — in progress; see [Known Gaps](#known-gaps-not-yet-persisted)

## Tech Stack

| Layer | Choice |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router, Turbopack) — **note:** this version renames `middleware.ts` → `proxy.ts`; see [AGENTS.md](./AGENTS.md) |
| Language | TypeScript 5.7 (strict) |
| UI | React 19, Tailwind CSS 4, [shadcn/ui](https://ui.shadcn.com) |
| Icons | lucide-react |
| Database | PostgreSQL via [Prisma ORM](https://www.prisma.io) 6 |
| Auth | [Auth.js v5](https://authjs.dev) (`next-auth`), Credentials + optional Google OAuth, JWT sessions |
| Object storage | [Cloudflare R2](https://developers.cloudflare.com/r2/) (S3-compatible) |
| Password hashing | bcryptjs |
| Package manager | pnpm |

## Architecture

### Authentication

- `lib/auth.config.ts` — edge-safe config (no Prisma/bcrypt) consumed by `proxy.ts`, which replaces Next.js middleware in this version and gates every route except `/login`, `/signup`, `/onboarding`, and `/api/auth`.
- `lib/auth.ts` — full Auth.js config: Credentials provider that checks a bcrypt hash against `User.password`, plus the optional Google provider.
- Sessions are JWT-based (required for a Credentials provider) and carry `id` + `role`, typed via `types/next-auth.d.ts`.
- `app/(auth)/login` and `app/(auth)/signup` are the client-facing forms; `app/api/auth/register` validates and creates new users; `app/api/auth/[...nextauth]` is the Auth.js route handler.

#### Google sign-in (optional)

Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` (in `.env.local` locally, Railway Variables in production) to show **Continue with Google** on `/login` and `/signup`. Without both values the button is hidden and password login is unchanged.

- Create a Google Cloud OAuth 2.0 **Web application** client and register:
  - `http://localhost:3000/api/auth/callback/google`
  - `http://localhost:3000/api/account/link/google/callback`
  - Production equivalents on `https://prod4me.com` (see `DEPLOY.md`).
- **New Google users** complete `/onboarding` (role, username, optional phone/genres) before a `User` row exists. `User.password` is nullable; these accounts start passwordless.
- **Existing password accounts** are auto-linked only when Google marks the email verified (`email_verified: true`). Unverified emails are rejected; there is no dangerous email account linking.
- **Identities** live in `AuthIdentity` keyed by `(provider, providerAccountId)` — Google’s stable `sub`, never the mutable email.
- **Settings → Connected accounts** can link/unlink Google. Explicit linking accepts any verified Google account not already linked elsewhere; the account email does not change.
- Passwordless users can set a first password in Settings, which also unlocks email/phone changes (those flows still require the current password). Disconnecting Google is blocked while it is the only sign-in method.
- Artist genre interests are editable in Settings for all Artist accounts.

### Data model (`prisma/schema.prisma`)

```prisma
enum Role { PRODUCER ARTIST }

model User {
  id, email, password, name, role
  bio?, avatar?, banner?, theme?
  beats  Beat[]
}

model Beat {
  id, title, bpm?, musicalKey?, price
  audioKey, artKey?, artUrl?, artPreset?
  peaks    Json?     // waveform amplitude data, 0-1 normalized
  durationSec?
  plays, likes, saves, shares, comments   // denormalized counters
  producer  User @relation(...)
  tags      Tag[]
}

model Tag {
  id, name, slug
  type            TagType          // GENRE (default) | STYLE
  useCount                         // beats using this tag
  interestCount                    // users who picked it as a genre
  beats           Beat[]
  interestedUsers User[]           // users whose interests include it
}
```

`lib/beats.ts#getBeats()` is the single source of truth for shaping DB rows into the flat client format used by both the server-rendered feed (`app/page.tsx`) and `GET /api/beats`.

### File uploads (direct-to-storage)

No file ever passes through the Next.js server:

1. Client requests a presigned URL: `POST /api/uploads/presign` (`app/api/uploads/presign/route.ts`) — validates auth, role (`PRODUCER` only), MIME type, and file size against the limits in `lib/storage.ts`.
2. Client `PUT`s the file straight to R2 using the presigned URL (`lib/upload-client.ts#uploadWithProgress`, XHR with progress events).
3. Client computes audio duration and waveform peaks locally (Web Audio API), then `POST /api/beats` with the object key + metadata (`app/api/beats/route.ts`).

Storage keys are namespaced `audio/{userId}/{uuid}.{ext}` and `artwork/{userId}/{uuid}.{ext}` (`lib/storage.ts#buildKey`). Audio is private and served via short-lived presigned GET URLs; artwork is served from a public-read bucket.

| Kind | Allowed types | Max size |
|---|---|---|
| Audio | mp3, wav, aiff, flac | 250 MB |
| Artwork | png, jpg, gif, webp, mp4, webm, mov | 20 MB |

If a producer skips artwork upload, `artPreset` stores one of 6 built-in gradient presets (`components/app/artwork-slot.tsx`) and the feed renders that CSS gradient instead of an image.

### Waveform

- **At upload:** `lib/upload-client.ts#computePeaksFromBuffer()` decodes the audio via the Web Audio API, samples 128 bars, and normalizes each to the loudest peak (0–1 range). Stored as `Beat.peaks` (JSONB).
- **In the feed:** `components/app/waveform.tsx` renders 128 mirrored bars (played bars lime, unplayed white/25%), supports click/drag seeking via pointer capture, and shows elapsed/total time.
- **Fallback for old beats:** if a beat has no stored `peaks` (e.g. older uploads before peaks were saved), `components/app/feed.tsx` fetches the beat's presigned audio URL on first view and computes peaks client-side, caching the result in memory (`peaksCache`) so it's only computed once per session.

## Getting Started

### Prerequisites

- **Node.js 20+** — [download here](https://nodejs.org) (LTS is fine)
- **pnpm** — install with `corepack enable` then `corepack prepare pnpm@latest --activate`, or `npm install -g pnpm`
- **Docker Desktop** — [download here](https://www.docker.com/products/docker-desktop/) (runs PostgreSQL, recommended path)
- **A Cloudflare account with R2** — object storage is not self-hosted; files live in R2 buckets (set up below and in [Deploying to Vercel](#deploying-to-vercel) step 3)
- That's it — the database runs in Docker below, and files go straight to Cloudflare R2. If you'd rather install PostgreSQL natively, see [Running PostgreSQL without Docker](#running-postgresql-without-docker).

### 1. Environment variables

Copy the template and fill in the secret:

```bash
cp .env.example .env
```

Then edit `.env` and set `AUTH_SECRET` (any random string; generate one with `openssl rand -base64 32` — on Windows, run that in Git Bash, or just paste any long random string). The default for Postgres matches `docker-compose.yml`, so nothing else needs to change. Storage credentials go in **`.env.local`** (gitignored): copy the `R2_*` block from [.env.example](.env.example) and fill in your Cloudflare R2 token values (endpoint, access key ID, secret, bucket names, and the public bucket's custom domain in `R2_PUBLIC_URL`). The resulting `.env` should look like:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5433/prod4me"
AUTH_SECRET="<a long random string>"

# Optional — defaults shown match docker-compose.yml
# (nothing else is needed here; R2 values live in .env.local)
```

`STRIPE_SECRET_KEY` (test mode) is optional — without it, paid checkout is disabled but everything else works.

`STRIPE_SANDBOX_ACCOUNT_ID` is an optional local seed setting. Put it in **`.env.local`** (the same file as the `R2_*` values; `scripts/seed-recommendations.ts` reads `.env.local`, and a shell variable takes precedence). Set it to a Stripe sandbox connected-account id (`acct_...`) whose `stripe_transfers` capability is active to seed `rec-producer-1` as `ACTIVE` for checkout testing. Leave it unset to seed them as `NOT_STARTED` with BUY NOW disabled; re-seeding preserves any existing real account id.

> **Note:** the database **must have the [pgvector](https://github.com/pgvector/pgvector) extension** — the recommendation system stores 512-dimension tag/taste vectors (see the `add_pgvector_tag_vectors` migration). A plain vanilla Postgres will fail on `prisma migrate deploy`. The Docker image below (`pgvector/pgvector:pg17`) ships with it preinstalled; for native installs, see the per-OS notes.

### 2. Install dependencies

```bash
pnpm install
```

### 3. Start PostgreSQL

```bash
docker compose up -d
```

This starts:

| Service | Container | What it runs |
|---|---|---|
| PostgreSQL 17 + pgvector | `prod4me-postgres` | DB `prod4me`, user `postgres`, password `postgres` — port **5433** (not 5432, so it cannot shadow a natively installed Postgres; override with `POSTGRES_PORT`) |

(Object storage is Cloudflare R2 — there is nothing to start locally, just the `R2_*` values in `.env.local`.)

Verify it's healthy:

```bash
docker compose ps          # postgres should show "healthy"
```

#### Running PostgreSQL without Docker

If you prefer a native PostgreSQL install (or can't use Docker for it), install **PostgreSQL 15+ plus the pgvector extension**, create the database, and point `DATABASE_URL` at it. Install/start commands per OS:

**macOS (Homebrew)**

```bash
brew install pgvector
brew services start postgresql@17      # starts now + on login; use `stop` to stop
createdb prod4me                       # pgvector is available to CREATE EXTENSION immediately
```

**Windows** — install [PostgreSQL](https://www.postgresql.org/download/windows/) (the EDB installer), then the [pgvector Windows build](https://github.com/pgvector/pgvector#windows) (`nmake /f Makefile` needs VS Build Tools, or copy prebuilt DLLs). Alternatively use WSL2: `sudo apt install postgresql-17 pgvector...`. Start it and set it to auto-run:

```powershell
# Start / stop / auto-start the "postgresql-x64-17" Windows service:
net start postgresql-x64-17
net stop  postgresql-x64-17
sc config postgresql-x64-17 start=auto
# Create the database (run in PowerShell, postgres superuser):
& "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -U postgres prod4me
```

**Linux (Debian/Ubuntu)**

```bash
sudo apt install postgresql postgresql-contrib postgresql-17-pgvector  # package name varies; pgvector is in PGDG repos
sudo systemctl enable --now postgresql    # starts now + on boot
sudo -u postgres createdb prod4me
```

Then update `.env` with your local credentials, e.g. `DATABASE_URL="postgresql://postgres:<your-password>@localhost:5432/prod4me"`, and run the migration — it will run `CREATE EXTENSION vector` itself. If it errors with `could not open extension control file .../vector.control`, pgvector isn't installed for that Postgres — that's the error to fix before continuing.

**Where the data lives:** Docker stores it in the `postgres-data` named volume (survives `docker compose down`; wiped only by `docker compose down -v`). Native installs store it in the standard data directory per OS.

### 4. Set up the database

```bash
pnpm exec prisma migrate deploy   # apply migrations (also enables the pgvector extension)
pnpm seed                          # optional: seed demo producers, artist, and tags (no beats)
```

### 5. Run the dev server

```bash
pnpm dev
```

App runs at [http://localhost:3000](http://localhost:3000).

### Seed accounts (password: `password123`)

`pnpm seed` (`prisma/seed.mjs`) creates 4 demo PRODUCER accounts (`melok@prod4me.dev`, `niasaint@prod4me.dev`, `junogrey@prod4me.dev`, `treytwo@prod4me.dev`), one verified ARTIST account `artist@test.com`, and tags. It does **not** create a `producer@test.com` account or any beats.

Beats come from the recommendation fixtures:
```bash
node --env-file=.env scripts/seed-recommendations.ts
```
This creates `rec-a@prod4me.dev`, `rec-b@prod4me.dev`, `rec-c@prod4me.dev`, `rec-producer-1@prod4me.dev`, `rec-producer-2@prod4me.dev`, 30 beats, and 6 tags. Seeded beats upload a real fixture WAV and store waveform peaks, so they play and show a waveform without manual re-upload.

### `pnpm start` requirements (production mode)

`pnpm start` runs the production env check (`lib/env.ts`) and exits unless required settings are present. Locally you need dummy/real values for `DATABASE_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_BUCKET`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`, `ADMIN_EMAILS`, and `APP_URL` (or `RAILWAY_PUBLIC_DOMAIN`). When `STRIPE_SECRET_KEY` is set, `STRIPE_CONNECT_WEBHOOK_SECRET` and `STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET` are also required. In addition to the four commonly-missing local values — `AUTH_TRUST_HOST`, `RESEND_API_KEY`, `STRIPE_CONNECT_WEBHOOK_SECRET`, `STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET` — add them to `.env` or `.env.local` before running `pnpm start`.

### Tests

The database-backed suites need both `.env` and `.env.local` (the latter supplies R2/storage settings):

```bash
node --env-file=.env --env-file=.env.local --test scripts/deep-link.test.ts
node --env-file=.env --env-file=.env.local --test scripts/feed.test.ts
node --env-file=.env --env-file=.env.local --test scripts/rec.test.ts
```

`feed.test.ts` and `rec.test.ts` fail without `.env.local`.

To prove real verification-email delivery through Resend (uses a real `RESEND_API_KEY`, sends the verification template to `delivered@resend.dev`, and waits up to ~60 seconds for `last_event=delivered`):

```bash
node --env-file=.env --env-file=.env.local scripts/check-email.ts
```

Unset `RESEND_BASE_URL` for this check; FreeResend has no sent-message lookup and the script exits with a clear message instead of guessing. The script never prints the API key, prints the sender Resend accepted and whether the dev fallback ran, and exits non-zero if the key/sender is wrong or delivery fails.

`EMAIL_FROM` must use a domain verified in your Resend account (e.g. `PROD4ME <no-reply@prod4me.com>` once `prod4me.com` is verified), and `RESEND_API_KEY` must be allowed to send from that domain: a sending-only key restricted to another domain, or a key from a different Resend team, is refused with "This API key is not authorized to send emails from …" even when the domain is verified. Fix that in Resend by giving the key full or sending access to the domain, or by creating a new key in the team where the domain is verified. Outside production only, when Resend refuses the `EMAIL_FROM` sender (domain not verified, or the key may not send from it), `sendEmail()` logs a warning and retries the same message once from `PROD4ME <onboarding@resend.dev>`. That sandbox sender only delivers to the Resend account owner's own address and to `*@resend.dev` test addresses, so the fallback keeps local checks working but does not reach real users. Production never falls back: the send fails with the reason and what to fix. FreeResend is never retried.

CSP check (against a running production server):

```bash
BASE_URL=http://localhost:3000 node scripts/check-csp.ts
```

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start the Next.js dev server |
| `pnpm build` | Production build |
| `pnpm start` | Start the production server (after `build`) |
| `pnpm seed` | Seed 4 demo producers, `artist@test.com`, and tags (no beats) |
| `node --env-file=.env scripts/seed-recommendations.ts` | Seed the recommendation fixtures: 3 artists, 2 producers, 30 beats, 6 tags, and fixture audio |
| `pnpm seed:dump` | Seed the full recommendation demo dataset |
| `pnpm seed:dump:clean` | Wipe the recommendation demo dataset |
| `pnpm exec prisma migrate deploy` | Apply pending DB migrations |
| `pnpm exec prisma studio` | Browse the database in a local web UI |

## Deploying to Vercel

You don't need any of the local setup above to use the app in production — Vercel hosts the Next.js app, a cloud Postgres holds the data, and Cloudflare R2 holds the files. Everything below is a one-time setup; after that, **every push to GitHub redeploys automatically**, so you can edit from GitHub's web editor, this laptop, or any machine.

Architecture: **Vercel** (Next.js app + API routes) → **Neon** (serverless Postgres with pgvector) and **Cloudflare R2** (S3-compatible file storage). Files still go browser → presigned URL → R2 directly, never through the server.

You'll need free accounts on [Vercel](https://vercel.com), [GitHub](https://github.com), [Cloudflare](https://dash.cloudflare.com/sign-up), and — optionally — [Stripe](https://stripe.com).

### 1. Push the repo to GitHub

```bash
git remote add origin https://github.com/<you>/prod4me.git
git push -u origin main
```

### 2. Provision the database (Neon)

Easiest: in the Vercel dashboard → your project → **Storage** → create a **Neon** database. Neon supports pgvector (your migrations enable it automatically) and Vercel injects `DATABASE_URL` for you. Alternatively create it directly at [neon.tech](https://neon.tech) and copy the **pooled** connection string yourself.

Run the migrations and optional seed from this laptop against the cloud DB:

```bash
DATABASE_URL="<neon pooled connection string>" pnpm exec prisma migrate deploy
DATABASE_URL="<neon pooled connection string>" pnpm seed    # demo producers, artist, tags (no beats)
```

### 3. Create R2 buckets (Cloudflare)

In the Cloudflare dashboard → **R2**:

1. Create two buckets: `prod4me-private` (beat audio) and `prod4me-public` (artwork, avatars, banners, playlist covers).
2. On `prod4me-public`: Settings → **Public access** → connect a custom domain (e.g. `media.<your-domain>.com`) — this is what serves artwork images, and it becomes `R2_PUBLIC_URL`. Keys are served at the root of the domain.
3. `prod4me-private` stays private; audio is served via short-lived presigned URLs.
4. On **both** buckets: Settings → CORS policy — the browser must be allowed to PUT/GET cross-origin:

   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:3000", "https://<your-app>.vercel.app"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

5. Account-level: **R2 → Manage API tokens** → create a token with *Object Read & Write* scoped to these buckets. You get an Access Key ID + Secret (S3 credentials) and the account-specific endpoint: `https://<accountid>.r2.cloudflarestorage.com`.
### 4. Deploy on Vercel

Dashboard → **Add New… → Project** → import the GitHub repo → set Environment Variables (all environments):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon pooled connection string (auto-set if provisioned via Vercel Storage) |
| `AUTH_SECRET` | `openssl rand -base64 32` — **different from local** is fine, but changing it invalidates existing sessions |
| `R2_ENDPOINT` | `https://<accountid>.r2.cloudflarestorage.com` (scheme optional) |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | R2 API token credentials |
| `R2_PRIVATE_BUCKET` / `R2_PUBLIC_BUCKET` | `prod4me-private` / `prod4me-public` |
| `R2_PUBLIC_URL` | the artwork custom domain from step 2, e.g. `https://media.<your-domain>.com` |
| `STRIPE_SECRET_KEY` | optional — live/test key to enable paid checkout |
| `STRIPE_WEBHOOK_SECRET` | optional — see below |

Deploy. If the region picker is available, choose the region nearest your Neon database to keep DB round-trips fast.

### 5. Stripe webhook (if using payments)

Stripe dashboard → Developers → Webhooks → add endpoint `https://<your-app>.vercel.app/api/webhooks/stripe` (checkout.session.completed) → copy the signing secret into `STRIPE_WEBHOOK_SECRET`, then redeploy.

### 6. Editing after launch

Push to `main` → Vercel redeploys (preview URLs are generated for every branch/PR too). Schema changes: edit `prisma/schema.prisma`, run `pnpm exec prisma migrate dev` locally against your dev DB, commit the migration folder, then run `prisma migrate deploy` against Neon before/with the deploy.

## Project Structure

```
app/
  page.tsx                    Server component — auth check, loads user + beats, renders AppShell
  (auth)/login, signup/       Auth forms
  api/
    auth/                     Auth.js handlers + registration
    beats/                    GET (list) / POST (create) beats
    tags/                     GET tag autocomplete
    uploads/presign/          Presigned upload URL issuance

components/app/                Product UI (feed, upload, dashboard, profiles, modals, waveform, ...)
components/ui/                 shadcn primitives

lib/
  auth.ts, auth.config.ts     Auth.js configuration
  prisma.ts                   Prisma client singleton
  beats.ts                    DB → client beat shaping
  storage.ts                  R2 (AWS S3 SDK) client, presigning, key building
  upload-client.ts            Browser-side upload + waveform peak computation

prisma/
  schema.prisma
  migrations/
  seed.mjs

proxy.ts                       Route protection (Next.js 16's middleware.ts replacement)
docker-compose.yml              PostgreSQL (pgvector) service definition
```

## Recommendation Algorithm

The feed is personalized server-side. All logic lives in `lib/recommendations/`, and **every tunable number is exported from `lib/recommendations/constants.ts`** — tune there, nothing else hardcodes values.

### Signals

Every user interaction is stored as an `EngagementEvent` and weighted:

| Event | Weight |
|---|---|
| `BUY` (license granted — free claim or paid) | 6 |
| `OFFER` (offer sent) | 6 |
| `FOLLOW_PRODUCER` | 5 |
| `SAVE` | 4 |
| `LIKE` · `COMMENT` | 3 |
| `PLAY_COMPLETE` · `TAG_TAP` | 2 |
| `PLAY_50` (listened past 50%) | 1 |
| `SKIP` (beat visible < 3s) | −2 |

Events older than `EVENT_WINDOW_DAYS` (90) stop counting entirely. Every event's influence halves every `DECAY_HALF_LIFE_DAYS` (30): a week-old like counts ~1.14×, a two-week-old one ~1.30× — **weight × 0.5^(ageInDays / 30)**.

### Score formula

Each candidate beat is scored against the viewer's taste:

```
score = 0.60 × similarity      // cosine between the beat's tagVector and your tasteVector
      + 0.20 × producerAffinity // how much you engage this producer (normalized within the page)
      + 0.10 × recency          // 1 today → 0 at RECENCY_ZERO_DAYS (60)
      + 0.10 × popularity       // event count vs the page's most-engaged beat
      [+ FOLLOW_BONUS 0.15 if you follow the producer]  // capped at 1.0
```

Similarity comes from pgvector: beats carry a 512-dimension multi-hot vector over their tags (`L2-normalized`); users carry an accumulated, decayed `tasteVector` rebuilt after every event. Explore beats are picked so that **none** of their tags touched your taste.

### Feed composition

`GET /api/feed` returns `FEED_PAGE_SIZE` (10) beats: the **8 top-scored** ranked beats plus **2 random exploration beats** (zero-affinity tags), then funneled through the same exclusions — your own beats, anything you engaged within `SEEN_EXCLUSION_DAYS` (7 days), and sold exclusives. Pages page-length repeatedly with an opaque cursor that remembers everything delivered (no session duplicates). If filtering empties the page against small catalogs, it falls back gracefully (relaxed rules, then unowned-first, then anything) — the feed never renders blank.

### Cold start

New users (fewer than `COLD_START_MIN_EVENTS` = 5 events) are ranked by **popularity × recency** instead of similarity until the fifth event lands — after that the full score switches on automatically.

### Tag filtering

`GET /api/feed?tag=<name>` returns only beats carrying that tag (same exclusions, no exploration slots, 404 if the tag is unknown).

### Tuning

Open `lib/recommendations/constants.ts` — `EVENT_WEIGHTS`, `DECAY_HALF_LIFE_DAYS`, `EVENT_WINDOW_DAYS`, `VECTOR_DIM`, `SCORE_WEIGHTS`, `FOLLOW_BONUS`, `FEED_PAGE_SIZE` / `FEED_RANKED_SLOTS` / `FEED_EXPLORE_SLOTS`, `COLD_START_MIN_EVENTS`, `SEEN_EXCLUSION_DAYS`, `RECENCY_ZERO_DAYS`, `CANDIDATE_LIMIT`, and `SKIP_UNDER_MILLIS` — change, save, reload. Verification suites live in `scripts/*.test.ts` (`node --env-file=.env --env-file=.env.local --test scripts/feed.test.ts` and `scripts/rec.test.ts`) and the demo data is `node --env-file=.env scripts/seed-recommendations.ts` (login: `rec-a@prod4me.dev` / `password123`).

## Troubleshooting

| Symptom | Fix |
|---|---|
| `P1001: can't reach database server` | Postgres isn't running — `docker compose up -d postgres` (or start your native service), and check the port/credentials in `DATABASE_URL` match |
| `could not open extension control file .../vector.control` | pgvector isn't installed for your Postgres. Use the `pgvector/pgvector:pg17` Docker image, or install pgvector natively (see above), then rerun `pnpm exec prisma migrate deploy` |
| `Error: P1002 / connection timed out` on first start | Postgres container is still initializing — wait ~10s and retry; check `docker compose logs postgres` |
| Port 5433 already in use | Something else is bound to that port. Set `POSTGRES_PORT` in `.env` and `DATABASE_URL` to match |
| App starts fine but shows **no users or beats** | You are probably connected to the wrong Postgres. A natively installed Postgres on `127.0.0.1:5432` beats a container published on the `0.0.0.0`/`::` wildcard, so both can run at once and `localhost` silently picks the native one. Check which port holds your data — `psql -p 5432` vs `psql -p 5433` — and point `DATABASE_URL` at it. The container is on **5433** precisely so this cannot happen by accident |
| R2 uploads fail with `AccessDenied` / bucket errors | Check the `R2_*` values in `.env.local` (endpoint, key ID, secret, bucket names) and that the API token has *Object Read & Write* on both buckets. For browser PUT failures also check the bucket CORS rule (deploy step 3) |
| Login says "no account" | Run `pnpm seed` (accounts are only created by seeding or signup) |
| Stale DB state after schema changes | `docker compose down` keeps data; use `docker compose down -v` to wipe volumes and start fresh (then re-migrate + re-seed) |

## Known Gaps (not yet persisted)

These currently work as local/in-memory state only, not saved to the database:

- Linked tracks (the PostTrack modal's "post a track" entries are in-memory)

## A note on this Next.js version

This project pins a version of Next.js with breaking changes relative to the framework you may know (e.g., `proxy.ts` instead of `middleware.ts`). See [AGENTS.md](./AGENTS.md) and `node_modules/next/dist/docs/` for version-specific conventions before making routing or middleware changes.
