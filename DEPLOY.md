# Deploying PROD4ME to Railway

This guide takes PROD4ME from a GitHub repo to a running site on Railway. It assumes no Railway experience. Follow the steps in order. The first deploy takes about an hour, most of it spent waiting for DNS.

**What you'll end up with**, all in one Railway project:

| Service | What it is |
|---|---|
| `prod4me` | The Next.js web app (`next start`) |
| `pgvector` | Postgres with the `vector` extension |
| Audio bucket, Artwork bucket | Private S3-compatible storage (Railway Buckets) |
| `cron-expire-offers` | Hourly job: expires offers, cleans up rate limits |
| `cron-leaderboard` | Weekly job: saves last week's leaderboard |
| `email-validator` | Private email-address checker used at signup (no public URL) |
| `freeresend`, `freeresend-db` | Optional: self-hosted email through Amazon SES (step 5c, private) |

Outside Railway you'll use **Resend** (email), **Stripe** (test mode, with **Stripe Connect** to pay producers), and optionally **Twilio** (phone verification).

> Throughout this guide, `prod4me` is the name of the web service and `pgvector` is the name of the database service. If yours are named differently, use your names in every `${{ ... }}` reference.

---

## Before you start

- A Railway account (railway.com) on a plan that includes Buckets and cron services.
- The repo pushed to GitHub, with a branch you'll deploy from (this guide calls it the **production branch**, e.g. `main`).
- A domain you control (e.g. `prod4me.studio`). This is optional for a first test, since the Railway domain works too.
- Node.js 22.18 or newer on your computer (needed for step 7).
- Accounts at resend.com and stripe.com.

---

## 1. Create the project and database

1. In Railway, click **New Project → Empty project**.
2. Click **+ Create → Template**, search for **pgvector**, and deploy the pgvector template (image `pgvector/pgvector:pg18`).
   Don't use the standard "PostgreSQL" service. It isn't guaranteed to include the `vector` extension, and the migrations need it.
3. Wait until the service shows **Active**. Rename it to `pgvector` (service **Settings → Name**) if it isn't already.
4. Confirm the extension works. Open the `pgvector` service, go to the **Data** tab, open the query editor, and run:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
   ```
   You should see one row with `vector`. If you prefer `psql`, copy `DATABASE_PUBLIC_URL` from the service's **Variables** tab and run `psql "<that url>" -c "CREATE EXTENSION IF NOT EXISTS vector;"`.

   You don't strictly need this step, because the migration `20261103053000_add_pgvector_tag_vectors` runs the same `CREATE EXTENSION`. It's a quick check that you picked the right template.

   Also confirm the pgvector version is **0.8 or newer** (`SELECT extversion FROM pg_extension WHERE extname = 'vector';`). Feed candidate queries use `SET LOCAL hnsw.iterative_scan`, which older pgvector versions reject.

---

## 2. Create the storage buckets (Cloudflare R2)

PROD4ME stores files in [Cloudflare R2](https://developers.cloudflare.com/r2/) (S3-compatible) through the AWS S3 SDK (`lib/storage.ts`):

- **Audio** lives in a private bucket and is only reachable through presigned URLs (playback and license downloads).
- **Images** (artwork, avatars, banners, playlist covers) live in a public bucket served through a custom domain (`R2_PUBLIC_URL`). If you skip the custom domain, set `MEDIA_PROXY=1` instead and images load through `GET /api/media/<key>`, which replies with a 302 redirect to a presigned URL valid for 1 hour.

### 2a. Create the buckets and token

1. Cloudflare dashboard → **R2** → **Create bucket**: `prod4me-private` (beat audio) and `prod4me-public` (images).
2. On `prod4me-public`: **Settings → Public access → Custom domain** — connect a domain on your Cloudflare zone (e.g. `media.prod4me.com`). DNS is automatic, and keys are served at the root of that domain. This value becomes `R2_PUBLIC_URL`.
3. **R2 → Manage R2 API tokens → Create API Token**, scope *Object Read & Write* to both buckets. Note the **Access Key ID**, **Secret Access Key**, and the account endpoint `https://<accountid>.r2.cloudflarestorage.com`.

### 2b. Apply the CORS rule

Browsers upload directly to the buckets (presigned PUT) and play audio from them, so both buckets need a CORS rule. The rule is in [`docs/bucket-cors.json`](docs/bucket-cors.json).

1. Edit `docs/bucket-cors.json` and replace `https://prod4me.studio` with your real `APP_URL`.
2. Apply it with the AWS CLI (it works with any S3-compatible storage). Install it from https://aws.amazon.com/cli/, then run this for **each** bucket (Git Bash or macOS/Linux terminal), with the token's credentials:
   ```bash
   export AWS_ACCESS_KEY_ID="<access key id>"
   export AWS_SECRET_ACCESS_KEY="<secret access key>"
   aws s3api put-bucket-cors \
     --bucket "<bucket name>" \
     --cors-configuration file://docs/bucket-cors.json \
     --endpoint-url "https://<accountid>.r2.cloudflarestorage.com" \
     --region auto

   # check it
   aws s3api get-bucket-cors --bucket "<bucket name>" --endpoint-url "https://<accountid>.r2.cloudflarestorage.com" --region auto
   ```

> Buckets are created by hand here. The app never creates buckets or changes bucket policies at runtime.

---

## 3. Create the web service

### 3a. Deploy from GitHub

1. Click **+ Create → GitHub Repo** and pick the PROD4ME repo. Railway starts a first build. It's fine if that build fails because variables are missing.
2. Rename the service to `prod4me` (**Settings → Name**).
3. **Settings → Source**: set the branch to your production branch.
4. **Settings → Deploy**:
   - **Pre-deploy Command:** `pnpm db:deploy`
   - **Healthcheck Path:** `/api/health`
   - Leave the **Start Command** empty. Railway runs `pnpm start` (`next start`), which listens on Railway's `PORT` and on all interfaces automatically.

**Why migrations run in pre-deploy, not in the build:** the database is on Railway's private network, which isn't available while the app is being built. The pre-deploy command runs after the build, on the private network, with the service's variables, and before traffic moves to the new deploy. If a migration fails, the deploy stops and the old version keeps serving. `prisma` is in `dependencies`, not `devDependencies`, so it's available at that step. `postinstall` runs `prisma generate` during the build.

The healthcheck path tells Railway to switch traffic to a new deploy only once `/api/health` returns `200 {"ok":true,"db":true}`.

### 3b. Generate the secrets

Run each command on your computer and copy the output. Each run prints a new random value.

```bash
# AUTH_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# CRON_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

(`openssl rand -base64 32` in Git Bash works too.)

### 3c. Set the variables

Open the `prod4me` service, go to the **Variables** tab, and use **Raw Editor** to paste the block below, then fill in the values. `${{ ... }}` are Railway references. Railway replaces them with the other service's value, so they stay in sync.

```env
# core
DATABASE_URL=${{ pgvector.DATABASE_URL }}
AUTH_SECRET=<generated above>
AUTH_TRUST_HOST=true
APP_URL=https://prod4me.studio
CRON_SECRET=<generated above>
ADMIN_EMAILS=you@example.com

# storage (Cloudflare R2 — step 2)
R2_ENDPOINT=https://<accountid>.r2.cloudflarestorage.com
R2_ACCESS_KEY_ID=<R2 token access key id>
R2_SECRET_ACCESS_KEY=<R2 token secret>
R2_PRIVATE_BUCKET=prod4me-private
R2_PUBLIC_BUCKET=prod4me-public
R2_PUBLIC_URL=https://media.prod4me.com
# MEDIA_PROXY=1   # instead of R2_PUBLIC_URL, if the public bucket has no custom domain

# email (step 5)
RESEND_API_KEY=re_...
# optional: self-hosted FreeResend instead of Resend (step 5c; then RESEND_API_KEY=frs_...)
# RESEND_BASE_URL=http://freeresend.railway.internal:3000/api
EMAIL_FROM=PROD4ME <no-reply@prod4me.studio>

# email address check (step 5b)
EMAIL_CHECK_URL=http://email-validator.railway.internal:8080

# payments, test mode (step 6)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
# producer payouts, Stripe Connect (steps 6b-2 and 6b-3)
STRIPE_CONNECT_WEBHOOK_SECRET=whsec_...
STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET=whsec_...
# optional: the platform fee is set in the dev panel (Platform fee section)
# and stored in the database; this is only the fallback (default 12)
PLATFORM_FEE_PERCENT=12

# optional: phone verification
# TWILIO_ACCOUNT_SID=AC...
# TWILIO_AUTH_TOKEN=...
# TWILIO_VERIFY_SERVICE_SID=VA...

# optional: Google sign-in (leave both unset to hide the Google button)
# Create an OAuth 2.0 Web application client in Google Cloud and register the
# redirect URIs from section 3c-2 below.
# AUTH_GOOGLE_ID=...apps.googleusercontent.com
# AUTH_GOOGLE_SECRET=GOCSPX-...

# optional feature flags
# DEV_PANEL=1
# NEXT_PUBLIC_STUDIO_ENABLED=1
```

Notes:
- `DATABASE_URL` must be the **private** URL (`pgvector.DATABASE_URL`, not `DATABASE_PUBLIC_URL`). It's faster and doesn't cost egress.
- `R2_ENDPOINT` can be a full URL. The app strips `https://` itself.
- Every variable is described in [`.env.example`](.env.example).
- **If a required variable is missing, the server refuses to start** and the deploy log shows one message listing all of them, for example:
  ```
  PROD4ME cannot start: 2 required environment variable(s) missing:
    - RESEND_API_KEY
    - APP_URL (or RAILWAY_PUBLIC_DOMAIN)
  ```
- `NEXT_PUBLIC_STUDIO_ENABLED` and `APP_URL` are also read during the build. Railway passes service variables to the build, and changing a variable triggers a redeploy, so this happens automatically.

### 3c-2. Google sign-in (optional)

Google sign-in (SSO) is off until both `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set on the `prod4me` web service. Password login keeps working either way.

1. In Google Cloud, create (or open) a project and configure **Google Auth Platform**:
   - User type: **External**; publishing status: **In production** (Testing limits sign-in to 100 listed test users).
   - Branding: app name `PROD4ME`, support email, homepage `https://prod4me.com`, privacy policy `https://prod4me.com/privacy`, terms `https://prod4me.com/terms`; add authorized domain `prod4me.com`.
   - Data access: only basic `openid email profile` scopes (no sensitive/restricted scopes).
2. Create an OAuth 2.0 **Web application** client (use separate clients for dev and production if you like) and add these **Authorized redirect URIs**:
   - Production: `https://prod4me.com/api/auth/callback/google` and `https://prod4me.com/api/account/link/google/callback`
   - Local dev: `http://localhost:3000/api/auth/callback/google` and `http://localhost:3000/api/account/link/google/callback`
   - Optional JavaScript origins: `https://prod4me.com`, `http://localhost:3000`.
3. Copy the client ID/secret:
   - Local: `.env.local` (gitignored) as `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
   - Production: Railway → `prod4me` → **Variables** → `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Saving variables triggers a redeploy; `/login` then shows **Continue with Google**.
4. The migration `add_google_sso` (`prisma/migrations/20261223182407_add_google_sso`) makes `User.password` nullable and creates `AuthIdentity`. Railway's pre-deploy `pnpm db:deploy` applies it automatically before traffic moves. It is backward compatible with the previous app version.
5. Verify: log in with Google as a new user → onboarding creates the account; log in with Google using the verified email of an existing password account → it auto-links; use Settings → Connected accounts to connect/disconnect Google and Settings → Password to set a first password.

### 3c-3. YouTube import (optional)

YouTube import has a separate OAuth client and a server-side switch. Leave
`YOUTUBE_IMPORT_ENABLED` unset and the upload UI is hidden and every YouTube
endpoint refuses requests; existing imported beats stay visible.

1. In Google Cloud, enable **YouTube Data API v3** in the same project.
2. In **Google Auth Platform → Data Access**, add the sensitive scope
   `https://www.googleapis.com/auth/youtube.readonly` (approval/verification is
   Google's process; the app requests only this scope and no refresh token).
3. Create a **separate** OAuth 2.0 Web application client named
   `PROD4ME YouTube Import` (do not reuse the Google sign-in client). Authorized
   redirect URIs:
   - Production: `https://prod4me.com/api/youtube/oauth/callback`
   - Local dev: `http://localhost:3000/api/youtube/oauth/callback`
4. Set these on the `prod4me` web service (Railway → `prod4me` → **Variables**):
   ```env
   YOUTUBE_CLIENT_ID=...
   YOUTUBE_CLIENT_SECRET=...
   YOUTUBE_IMPORT_ENABLED=1
   ```
   Optional: `YOUTUBE_IMPORT_APP_DISABLED=1` disables only the future App Store
   client through the shared availability check (`GET /api/youtube/availability?client=app`).
5. Worker-only settings (set on `prod4me-worker`, not the web service):
   ```env
   YOUTUBE_IMPORT_ENABLED=1
   BGUTIL_POT_BASE_URL=http://bgutil-ytdlp-pot-provider.railway.internal:4416
   # Optional private proxy (never use public proxy lists or personal cookies):
   # YTDLP_PROXY=http://user:pass@private-proxy.example:8080
   ```
   Create the private provider service once: **+ Create → Docker Image**,
   image `brainicism/bgutil-ytdlp-pot-provider:2.0.2`, name it
   `bgutil-ytdlp-pot-provider`, do **not** expose a public domain, and confirm
   from the worker console:
   `curl -fsS http://bgutil-ytdlp-pot-provider.railway.internal:4416/ping`
   (must return HTTP 200).
6. The web app stores the short-lived access token only in an encrypted
   httpOnly cookie; it is never sent to client JavaScript, logs, job payloads
   or Postgres. Job payloads contain only the import row ID.
7. Imported files live under the producer's `audio/` (private bucket) and
   `artwork/` (public bucket) keys from `buildKey`; unpublished imports expire
   after 24 hours and the worker cleanup never deletes a beat-referenced file.

#### Worker image, pinned yt-dlp, ffmpeg, POT provider and proxy

The worker needs `yt-dlp`, `ffmpeg`/`ffprobe`, a Node JS runtime (for yt-dlp's
JavaScript challenge; the worker passes its own `process.execPath` as
`node:<path>`), and the bgutil plugin + provider. Use the checked-in
`worker/Dockerfile` for the `prod4me-worker` service (Railway → worker →
**Settings → Build → Builder: Dockerfile**, path `worker/Dockerfile`).

- **Pinned versions:** `worker/Dockerfile` uses `YTDLP_VERSION=2026.12.12` and
  `BGUTIL_VERSION=2.0.2`, matching the versions proven by the Railway smoke
  test (5/5 public videos, 320 kbps MP3, attempt 1).
- **Update procedure (YouTube changes often):**
  1. Change the `YTDLP_VERSION` ARG (and `BGUTIL_VERSION` only if needed).
  2. Run the smoke test on a worker/container with the new versions:
     ```bash
     YOUTUBE_SMOKE_VIDEOS="<id1>,<id2>,<id3>,<id4>,<id5>" \
     BGUTIL_POT_BASE_URL=http://bgutil-ytdlp-pot-provider.railway.internal:4416 \
     YTDLP_PLUGIN_DIRS=/opt/yt-dlp-plugins \
     node scripts/youtube-download-smoke.mjs
     ```
     It must print the success rate and exit 0; fix or pin an older release
     before deploying. Use public test videos you own or have permission to
     test; no cookies are used.
  3. Update the ARG and `DEPLOY.md` version note in the same commit.
- **Runtime dependencies confirmed on Railway:** Debian slim with glibc,
  `ca-certificates`, ffmpeg/ffprobe 7.1.6, pinned standalone yt-dlp
  2026.12.12, Node 26.15.0, bgutil provider 2.0.2 HTTP service, optional
  `YTDLP_PROXY`. `YTDLP_PATH`, `FFMPEG_PATH`, `FFPROBE_PATH`,
  `YTDLP_PLUGIN_DIRS`, `YTDLP_JS_RUNTIMES` and
  `YOUTUBE_IMPORT_PROCESS_TIMEOUT_MS` remain configurable without code changes.
  The worker enforces the 8-minute limit, 100MB audio cap, 25MB artwork cap,
  process timeouts and removes temp directories in `finally`; every external
  command is spawned as an argument array with `shell: false`.

### 3d. Domain

1. **Settings → Networking → Generate Domain** gives you `something.up.railway.app`. Until you add a custom domain, you can set `APP_URL` to that address (or leave `APP_URL` unset, since the app falls back to `RAILWAY_PUBLIC_DOMAIN`).
2. **Settings → Networking → Custom Domain**: enter `prod4me.studio` (or `www.prod4me.studio`). Railway shows a **CNAME** record. Add it at your DNS provider and wait until Railway shows the domain as verified (it issues the HTTPS certificate itself).
3. Set `APP_URL=https://prod4me.studio` (no trailing slash) and redeploy. Every email link, Stripe redirect, and image URL uses `APP_URL`, never the request's `Origin` header.
4. Update the CORS rule (step 2b) if the origin changed.

---

## 4. Create the cron services

Railway runs cron jobs as **separate services** that start on a schedule (in UTC, at most every 5 minutes), run one command, and exit. They don't read `vercel.json`, which has been removed. The jobs themselves are API routes in the app, protected by `Authorization: Bearer ${CRON_SECRET}`:

| Route | What it does |
|---|---|
| `GET /api/cron/expire-offers` | Marks overdue offers `EXPIRED` and deletes rate-limit rows older than 24h |
| `GET /api/cron/leaderboard` | Saves last week's top 50 beats and producers (does nothing if already saved) |
| `GET /api/cron/alerts` | Checks database connection usage and pg-boss job backlog, posting alerts to `ALERT_WEBHOOK_URL` |

Overdue offers are treated as expired at read time (`offerExpired` in `lib/offers.ts`), and checkout still expires them opportunistically. The hourly job is the writing backstop, not the only check.

Create three services. For each one:

1. **+ Create → Docker Image**, enter `curlimages/curl`. There's no repo and no build.
2. Rename it (see the names below).
3. **Variables**:
   ```env
   CRON_SECRET=${{ prod4me.CRON_SECRET }}
   APP_URL=${{ prod4me.APP_URL }}
   ```
4. **Settings → Deploy → Custom Start Command** (`sh -c` makes the shell fill in the variables):
   - `cron-expire-offers`:
     ```
     sh -c 'curl -fsS -m 60 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/expire-offers"'
     ```
   - `cron-leaderboard`:
     ```
     sh -c 'curl -fsS -m 60 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/leaderboard"'
     ```
   - `cron-alerts`:
     ```
     sh -c 'curl -fsS -m 60 -H "Authorization: Bearer $CRON_SECRET" "$APP_URL/api/cron/alerts"'
     ```
5. **Settings → Cron Schedule**:
   - `cron-expire-offers`: `0 * * * *` (every hour, on the hour)
   - `cron-leaderboard`: `5 5 * * 1` (Mondays 05:05 UTC, which is 00:05 Eastern in winter and 01:05 in summer, after the Monday–Sunday week has ended either way)
   - `cron-alerts`: `*/5 * * * *` (every 5 minutes)

`curl -f` exits with an error on any non-2xx response, so failed runs show up as failed in the service's cron history. Each run's output (e.g. `{"expired":0,"rateLimitsDeleted":12}`) is in its logs.

**Running a job by hand:** open the cron service and click **Run now** (or redeploy it). From your own computer you can also use the bundled script, which needs no dependencies and exits 1 on failure:

```bash
APP_URL=https://prod4me.studio CRON_SECRET=<secret> node scripts/cron-call.mjs leaderboard
APP_URL=https://prod4me.studio CRON_SECRET=<secret> node scripts/cron-call.mjs expire-offers
# or against your local dev server:
node --env-file=.env scripts/cron-call.mjs expire-offers
```

### 4a. Background worker (pg-boss)

The app writes jobs to the Postgres-backed `pg-boss` schema (`lib/jobs/queue.ts`);
a **separate Railway worker service** consumes them. Jobs: deduplicated taste
vector rebuilds (at most once per user per 30 seconds), transactional emails
(send-once guards stay in `lib/emails/send.ts`), failed-refund retries and
dead-letter alerts (the email and refund-retry queues share the `dead-letter`
queue; the worker sends one alert per dead-lettered job), the feed `BeatStats` refresh every 5 minutes, and the
current-week live leaderboard refresh every 10 minutes (queued once at startup
when the current week has no rows).

1. **+ Create → GitHub Repo**, same repository as the web service.
2. Name it `prod4me-worker`.
3. **Variables** (same core variables as the web service, including
   `DATABASE_URL=${{ pgvector.DATABASE_URL }}`, email/Stripe/R2 variables used
   by the job handlers, and `ALERT_WEBHOOK_URL` if alerting is configured) plus:
   ```env
   NODE_ENV=production
   PRISMA_CONNECTION_LIMIT=5
   WORKER_QUEUE_POOL_MAX=4
   ```
4. **Settings → Deploy → Custom Start Command**:
   ```
   node_modules/.bin/tsx worker/index.ts
   ```
   When YouTube import is enabled, build this service from `worker/Dockerfile`
   (see 3c-3) so the pinned yt-dlp/ffmpeg/POT plugin are present. Without the
   image the normal jobs still run, but YouTube imports fail to a fallback state.
5. Do not generate a public domain. Health is the process staying up; Railway
   restarts it if it exits. The worker gracefully drains jobs on SIGTERM.
6. The worker creates/migrates the `pgboss` schema on start. If deploying to a
   fresh database, start the worker once (or run the web deploy) before
   expecting jobs to be accepted.

### 4b. Connections, backups, recovery and alerts

**Postgres connections.** Every process shares the database's `max_connections`
limit. Check it with `SHOW max_connections;` (Railway's plan limit varies) and
keep planned usage under ~70%:

- Web replica: `PRISMA_CONNECTION_LIMIT` (default **10**) + `JOB_QUEUE_POOL_MAX`
  (pg-boss producer pool, default **2**).
- Worker: `PRISMA_CONNECTION_LIMIT` (**5**) + `WORKER_QUEUE_POOL_MAX` (**4**).
- Example: 3 web replicas = 3 × (10 + 2) = 36; worker = 9; total = 45.

The app applies `connection_limit` to `DATABASE_URL` automatically unless the
URL already contains one. Set both variables explicitly on each Railway
service so the arithmetic is visible in the Variables tab.

**Automated backups and recovery.**

- In Railway, open the `pgvector` Postgres service → **Backups** and enable
  scheduled automated backups (daily snapshot + point-in-time recovery if your
  plan supports it; set retention to at least 7 days). Record the backup
  schedule/timezone here when the project is provisioned: ______.
- **Test restore runbook** (run before launch and after any Postgres plan
  change; never overwrite production while testing):
  1. Take a fresh backup or download the latest Railway backup.
  2. Restore into a **new** disposable database/service (not the production
     database): for a Railway snapshot choose restore to a new service; for a
     custom dump use `pg_restore --no-owner --no-acl -d "$RESTORE_URL" dump.dump`.
  3. Point a temporary copy of the app at the restore URL, or run
     `DATABASE_URL="$RESTORE_URL" npx prisma migrate status` and spot-check row
     counts for `User`, `Beat`, `Payment`, `License`, `EngagementEvent`.
  4. Verify `/api/health` returns `{ "ok": true, "db": true }` against the
     restored copy, then delete the disposable database.
  5. Record the date, backup timestamp, restore duration and row-count check in
     the deploy log.

  **Local test restore already completed:** on 2026-12-26 against the local
  `prod4me-postgres` container, `pg_dump -Fc` → `pg_restore` into a fresh
  database succeeded, `prisma migrate status` reported the schema up to date,
  and `User`/`Beat`/`Payment`/`License`/`EngagementEvent` row counts matched the
  source.

**Alerts.** Set `ALERT_WEBHOOK_URL` on the web and worker services; alerts are
JSON POSTed there (Slack-compatible incoming webhook works). The in-app sweep
`GET /api/cron/alerts` runs every 5 minutes and the worker alerts on exhausted
refund retries. Configure platform log/metrics alerts for the two aggregate
signals:

| Signal | Threshold / source | Cover |
|---|---|---|
| Error rate | 5xx responses or error logs > 1% of requests over 5 min | Railway log/metrics alert or log drain (reply URL: `ALERT_WEBHOOK_URL`) |
| p95 latency | Feed pages p95 > 500 ms or event writes p95 > 200 ms over 5 min | Railway metrics/log drain (structured request timings) |
| Database connections | ≥ 80% of `max_connections` (`ALERT_DB_CONNECTION_PCT`, default 80) | `/api/cron/alerts` → `db_connections` |
| Job backlog | ≥ 500 queued+active jobs (`ALERT_JOB_BACKLOG_THRESHOLD`, default 500) | `/api/cron/alerts` → `job_backlog` |
| Failed refunds / dead letters | Any job moved to the shared `dead-letter` queue (retries exhausted, expired or crashed) | Worker sends one `failed_refund` / `job_failure` alert per job (dead-letter jobs are excluded from the backlog count) |

The starting performance targets for the final load test are p95 < 500 ms for
feed pages, < 200 ms for event writes, error rate < 0.1%, and stable database
connections/job backlog for 30 minutes.

---

## 5. Email (Resend)

1. In Resend, go to **Domains → Add Domain** and enter your domain (e.g. `prod4me.studio`). Using a subdomain such as `mail.prod4me.studio` keeps email DNS separate.
2. Resend shows DNS records, usually an MX and a TXT (SPF) record for sending, and a TXT (DKIM) record. Add each one exactly as shown at your DNS provider. Adding a DMARC TXT record (`_dmarc`, value `v=DMARC1; p=none;`) is recommended.
3. Click **Verify** in Resend and wait until the domain shows **Verified**. This can take from a few minutes to a few hours.
4. **API Keys → Create API Key** (sending access) and set it as `RESEND_API_KEY`.
5. Set `EMAIL_FROM` to an address on the verified domain, e.g. `PROD4ME <no-reply@prod4me.studio>`.

In production a missing `RESEND_API_KEY` stops the server at startup. The development "print the email to the console" fallback never runs in production, and reset links are never returned in API responses.

The app sends these emails through Resend, only to accounts with a verified email: verification and password emails, **purchase receipts** (artist), **sale notifications** (producer), **free-claim confirmations**, and **offer updates** (new, countered, accepted, declined, expired, exclusive sold). Each one is sent once, even if Stripe delivers a webhook twice. Users can turn offer and sale emails off in **Settings → Email notifications**. Receipts and free-claim confirmations are always sent.

### 5a-1. Inbound email → feedback (optional)

Replying to a feedback notification email can itself become feedback:

1. In Resend, go to **Webhooks → Create Webhook**, event **Email Received** (`email.received`), URL `https://<your-domain>/api/webhooks/resend`.
2. Copy the **Signing secret** (`whsec_…`) and set it as `RESEND_WEBHOOK_SECRET` on the web service.
3. Unsigned or tampered requests get 401; redelivered emails are deduplicated (the svix id is stored unique per row); replies from your own domain are ignored.

---

## 5b. Email validator

At signup and when someone changes their email, the app checks the address first: syntax, whether the domain exists and has MX records, and known throwaway domains. It also suggests fixes for typos ("Did you mean name@gmail.com?"). The check runs on **our own private copy** of the open-source Rapid Email Verifier (`umutert/emailvalidator`), so signup addresses never leave the project. The app never calls the public hosted API.

It doesn't prove an inbox exists. The verification link still does that. If the validator is down or slow (3-second timeout), the check is skipped and signups keep working.

1. In the project, click **+ Create → Docker Image** and enter the pinned image:
   ```
   umutert/emailvalidator@sha256:78ab88d3bb19cf3501d794522ad527a53ba77ab59b8a969f65d3ac70651181ac
   ```
2. Name the service `email-validator`. Under **Variables**, set `PORT=8080`.
3. **Don't generate a public domain.** Under **Settings → Networking**, there should be no public domain. The service is only reachable on the private network. (Redis, Prometheus, and Grafana are optional for this image and aren't needed.)
4. On the `prod4me` web service, set:
   ```env
   EMAIL_CHECK_URL=http://email-validator.railway.internal:8080
   ```
   and redeploy it.
5. **Test it from inside the project.** Your computer can't reach `*.railway.internal`, so run the test in the web service's own container with `railway ssh` (Railway CLI from step 7b, linked to the project):
   ```bash
   railway ssh --service prod4me
   # then, inside the container:
   for e in name@gmail.com name@gmial.com name@no-such-domain-zzqx.com x@mailinator.com; do
     node -e "fetch(process.env.EMAIL_CHECK_URL+'/api/validate?email='+encodeURIComponent(process.argv[1])).then(r=>r.json()).then(d=>console.log(process.argv[1],'→',d.status,d.typoSuggestion??''))" "$e"
   done
   exit
   ```
   Expected: `VALID`, `NO_MX_RECORDS name@gmail.com`, `INVALID_DOMAIN`, and `DISPOSABLE`. Then try the same addresses on the live signup form. It should suggest `gmail.com` and reject the other two.
6. **If the web service can't reach it:** check that both services are in the **same project and environment**, that the name in `EMAIL_CHECK_URL` matches the service name exactly (`email-validator`), and look at the validator's **Deploy Logs**. While it's unreachable, the web service logs `email-check: validator unavailable` (never the address) and signups still go through.

**Updating the image on purpose:** the digest is pinned so a new upstream image is never pulled by surprise. To update:
1. Locally: `docker pull umutert/emailvalidator:latest`, then `docker inspect --format='{{index .RepoDigests 0}}' umutert/emailvalidator:latest` to get the new digest.
2. Put the new `image@sha256:…` in `docker-compose.yml`, run `docker compose up -d email-validator`, and test the four addresses above with `curl "http://localhost:8080/api/validate?email=name@gmial.com"`. Check that the response still has `status` and `typoSuggestion`, since `lib/email-check.ts` reads those fields.
3. Change the image on the Railway `email-validator` service (**Settings → Source → Image**) to the same digest and redeploy.

---

## 5c. Self-hosted email (FreeResend + Amazon SES)

> **Status: evaluated, built, and deliberately not in use.** PROD4ME sends through **Resend** (step 5). The code path below is finished and tested, but switched off — `RESEND_BASE_URL` is unset, so nothing here runs and **no AWS account is required**. It was left in place as an escape hatch, not as work in progress.
>
> **Why Resend won.** FreeResend needs an always-on service plus its own Postgres (~$10–15/month on Railway) to save ~$0.10 per 1,000 emails. Resend's free tier covers a few thousand emails a month; the break-even is somewhere north of **100k emails/month**, which is far above current volume. The bigger objection is that SES bounce and complaint notifications can't reach FreeResend in this private setup (5c-5, note 6), and AWS suspends SES accounts over bounce rates — so the deliverability blind spot arrives exactly at the volume that would justify switching.
>
> **Revisit when** monthly volume approaches ~100k, or AWS is already in use for other infrastructure. If so, fix the bounce webhook first.

This step is **optional**. Resend (step 5) works on its own. FreeResend is a self-hosted, open-source service that accepts the same API calls as Resend and delivers mail through **Amazon SES**, which is much cheaper at volume. Switching between the two only takes environment variables, so you can keep Resend running while SES is set up and approved, and switch back at any time.

**How it fits together:**

| Service | What it is |
|---|---|
| `freeresend` | The FreeResend app, built from your fork. Private: no public domain once set up. |
| `freeresend-db` | Its own Postgres database. Separate from `pgvector`. |
| Amazon SES | Actually delivers the email. FreeResend talks to it with an AWS access key. |

PROD4ME sends to `http://freeresend.railway.internal:3000/api/emails` over Railway's private network, using an API key that starts with `frs_`.

> **Why it must stay private:** FreeResend's `POST /api/setup` endpoint creates the admin user and has no login check. Its dashboard only needs a public URL during the one-time setup in 5c-5.

### 5c-0. Run FreeResend on your machine first

`docker-compose.yml` has a `freeresend` profile, so you can try the whole thing locally before touching Railway. It starts FreeResend and a Postgres of its own, built from the pinned upstream commit:

```bash
docker compose --profile freeresend up -d --build
```

The first build takes a few minutes (it runs `npm ci` and `next build` inside the image). Then:

| Where | What |
|---|---|
| `http://localhost:3100` | FreeResend's dashboard (port 3000 is `next dev`) |
| `127.0.0.1:5434` | its Postgres, separate from PROD4ME's |

1. Create the admin user once: `curl -X POST http://localhost:3100/api/setup`
2. Log in with `FREERESEND_ADMIN_EMAIL` / `FREERESEND_ADMIN_PASSWORD` from your `.env` (defaults are in `docker-compose.yml`).
3. Add a domain and create an API key exactly as in 5c-5, then point your local `.env` at it:
   ```env
   RESEND_BASE_URL=http://localhost:3100/api
   RESEND_API_KEY=frs_...
   EMAIL_FROM=PROD4ME <no-reply@mail.prod4me.studio>
   ```
   Restart `next dev` — `lib/email.ts` reads these when the module loads.

**What local mode can and cannot do.** The dashboard, the database, API keys and the request path are all real, so this is the cheapest way to confirm PROD4ME talks to FreeResend correctly. **Delivery is not local**: `POST /api/emails` refuses any domain SES hasn't verified (`{"error":"Domain not verified"}`), so sending still needs the AWS credentials from 5c-3 in your `.env`. Without them the dashboard runs fine and sends fail.

Stop **just** these three again with:

```bash
docker compose --profile freeresend rm -sf freeresend freeresend-db freeresend-db-init
```

> Do **not** use `docker compose --profile freeresend down` for this. `down` is project-wide and ignores the profile: it tears down `postgres` and `email-validator` too. Add `docker volume rm prod4me_freeresend-db-data` if you also want FreeResend's database gone.

Nothing from FreeResend is committed to this repo: the image is built straight from git. Set `FREERESEND_CONTEXT` and `FREERESEND_SCHEMA_URL` in `.env` to build from your own fork instead (see `.env.example`).

### 5c-1. Fork FreeResend and pin a commit

1. Open `https://github.com/eibrahim/freeresend` and click **Fork**. Create the fork under your own GitHub account.
2. You'll deploy from **your fork**, never from upstream. That way an upstream change can never deploy by surprise.
3. Write down the commit you're deploying: on your fork's main page, the short commit hash is shown next to the latest commit message (e.g. `a1b2c3d`). Keep it in a note together with today's date.

### 5c-2. Create FreeResend's database

1. In the Railway project, click **+ Create → Database → Add PostgreSQL**. Rename the new service to `freeresend-db` (**Settings → Service name**).
   - Use Railway's standard Postgres template. It has SSL enabled, which FreeResend needs, because it always connects with SSL.
   - **Don't reuse `pgvector`.** FreeResend's tables must not mix with PROD4ME's.
2. Load FreeResend's schema. You need `psql` on your computer (it comes with PostgreSQL; on Windows, run these commands in Git Bash after installing PostgreSQL) and the Railway CLI from step 7b:
   ```bash
   # get the schema file from YOUR fork (replace YOUR-GITHUB-NAME)
   git clone https://github.com/YOUR-GITHUB-NAME/freeresend.git
   cd freeresend

   # in this folder: link to the PROD4ME Railway project (choose the project and the production environment)
   railway link

   # opens psql connected to freeresend-db
   railway connect freeresend-db
   ```
   At the `railway=#` prompt, run:
   ```sql
   \i database.sql
   \dt
   \q
   ```
   `\dt` should list FreeResend's tables. If `\i` says the file isn't found, you started `railway connect` from a different folder. Quit with `\q` and run it again from the `freeresend` folder.
3. **Delete the admin row the schema seeds.** `database.sql` ends with an `INSERT` that creates an `admin@freeresend.com` user, with a comment claiming the password is `changeme123`. The hash shipped upstream does not verify against that password, so the account can't be used as documented — but it is still an admin row nobody owns. Remove it; 5c-5 creates the real admin from `ADMIN_EMAIL`:
   ```sql
   DELETE FROM users WHERE email = 'admin@freeresend.com';
   ```
4. **Load `database.sql` only once.** Its `CREATE TRIGGER` statements have no `IF NOT EXISTS`, so a second run stops with `ERROR: trigger "update_users_updated_at" for relation "users" already exists`. The tables are unharmed, but see 5c-10 before re-running anything.

### 5c-3. AWS: account, region and a limited IAM user

1. Create an AWS account at `aws.amazon.com` if you don't have one. Turn on multi-factor authentication for the root user.
2. **Pick one region** and use it everywhere (e.g. `us-east-1`). SES settings, verified domains, sandbox status and sending limits are **per region**, and the region you verify the domain in must be the one in `AWS_REGION` on the `freeresend` service. Verifying in `us-east-1` while FreeResend points at `us-west-2` gives a domain that looks verified in the console and still fails to send. The region selector is at the top right of the AWS console.
   - Cost, for sizing expectations: SES charges per outbound email (about **$0.10 per 1,000** at the time of writing, plus data) with no monthly minimum — check the SES pricing page for current numbers. This is the reason to run SES instead of Resend at volume; below a few thousand emails a month the difference is not worth the operational work.
3. Create an IAM user that can **only** use SES:
   1. Open **IAM → Users → Create user**. Name it `freeresend-ses`. Don't give it console access.
   2. Choose **Attach policies directly → Create policy → JSON**, paste the policy below, and name it `FreeResendSES`:
      ```json
      {
        "Version": "2012-10-17",
        "Statement": [
          {
            "Effect": "Allow",
            "Action": [
              "ses:SendEmail",
              "ses:SendRawEmail",
              "ses:VerifyDomainIdentity",
              "ses:GetIdentityVerificationAttributes",
              "ses:DeleteIdentity",
              "ses:CreateConfigurationSet",
              "ses:VerifyDomainDkim",
              "ses:GetIdentityDkimAttributes"
            ],
            "Resource": "*"
          }
        ]
      }
      ```
      These are exactly the permissions FreeResend's README lists. Don't add others.
   3. Back on the user screen, attach `FreeResendSES` and create the user.
   4. Open the user → **Security credentials → Create access key → Application running outside AWS**. Copy the **Access key ID** and **Secret access key** now. AWS shows the secret only once.
4. **Never use the AWS root account's keys.** If you ever created root access keys, delete them (**Account → Security credentials**).

### 5c-4. Create the `freeresend` service

1. In the project, click **+ Create → GitHub Repo** and choose **your fork** of `freeresend`. Rename the service to `freeresend`. Railway finds the `Dockerfile` and builds it (Node 22, `node server.js` on port 3000).
2. Generate two secrets on your computer (Git Bash on Windows):
   ```bash
   # NEXTAUTH_SECRET
   openssl rand -base64 32
   # ADMIN_PASSWORD (save it in your password manager)
   openssl rand -base64 24
   ```
3. Open **Settings → Networking → Generate Domain** to get a **temporary** public URL such as `https://freeresend-production-xxxx.up.railway.app`. You'll remove it again in 5c-5.
4. On the `freeresend` service, open **Variables → Raw Editor** and paste:
   ```env
   DATABASE_URL=${{ freeresend-db.DATABASE_URL }}
   NEXTAUTH_SECRET=<generated above>
   NEXTAUTH_URL=https://freeresend-production-xxxx.up.railway.app
   AWS_REGION=us-east-1
   AWS_ACCESS_KEY_ID=<from the IAM user>
   AWS_SECRET_ACCESS_KEY=<from the IAM user>
   ADMIN_EMAIL=you@example.com
   ADMIN_PASSWORD=<generated above>
   PORT=3000
   HOSTNAME=0.0.0.0
   ```
   - **`HOSTNAME=0.0.0.0` is required.** Next.js standalone servers listen on the address in `HOSTNAME`. Docker sets `HOSTNAME` to the container's own name, and FreeResend's Dockerfile doesn't override it, so without this line the app listens on the wrong address and can't be reached.
   - **Leave these unset:** `DO_API_TOKEN` (DigitalOcean DNS automation), all `STATS_*` and `UMAMI_*` variables, and `STRIPE_SECRET_KEY`. FreeResend doesn't need them here.
5. Deploy and wait until the service shows **Active**. The **Deploy Logs** should end with Next.js's `Ready` line.

### 5c-5. One-time setup in the FreeResend dashboard

1. Create the admin user. Run this once, with your temporary URL:
   ```bash
   curl -X POST https://freeresend-production-xxxx.up.railway.app/api/setup
   ```
   Expected: `{"success":true,...}`.
2. Open the temporary URL in your browser and log in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
3. **Add the sending domain**, e.g. `mail.prod4me.studio`. If you already use that subdomain with Resend, pick another one (e.g. `ses.prod4me.studio`) so the two providers' DNS records don't clash.
   - FreeResend shows the DNS records to add: the SES verification **TXT** record, **3 DKIM CNAME** records, an **SPF** TXT record and a **DMARC** TXT record.
   - Add each one exactly as shown at your DNS provider. Some providers add your domain to the name automatically: if the record name is `_amazonses.mail.prod4me.studio` and your provider appends `prod4me.studio`, enter only `_amazonses.mail`.
   - Click **Check Verification** every few minutes until the domain shows as verified. DNS can take from a few minutes to a few hours.
4. **Create an API key** for the verified domain. Copy the full key from the green success message (it looks like `frs_keyId_secretPart`), not the masked one in the table. Save it in your password manager.
5. **Remove the public domain:** `freeresend` → **Settings → Networking** → delete the generated domain. FreeResend is now reachable only on the private network, as `freeresend.railway.internal`.
   - For later dashboard changes (another domain, a new key), generate a domain again, make the change, and delete it afterwards. Update `NEXTAUTH_URL` if the URL is different.
6. **Known limitation:** SES bounce and complaint notifications go to FreeResend's `/api/webhooks/ses`, which needs a public URL. In this private setup they're skipped, so FreeResend won't record bounces. Email verification at signup and the address check (step 5b) keep the bounce rate low. Watch the bounce and complaint rates in the SES console (**Account dashboard**) instead.

### 5c-6. Point PROD4ME at FreeResend

1. On the `prod4me` web service, set:
   ```env
   RESEND_BASE_URL=http://freeresend.railway.internal:3000/api
   RESEND_API_KEY=frs_...
   EMAIL_FROM=PROD4ME <no-reply@mail.prod4me.studio>
   ```
   `EMAIL_FROM` must use the domain you verified in FreeResend, and must hold exactly one address. The server refuses to start if it's missing or unparseable while `RESEND_BASE_URL` is set.

   > **The display name is dropped on SES.** FreeResend validates `from` as a bare email address, so `lib/email.ts` sends `no-reply@mail.prod4me.studio` rather than `PROD4ME <no-reply@mail.prod4me.studio>`; mail through FreeResend shows the address alone in the inbox, while Resend still shows "PROD4ME". To keep the name, change `from` in `sendEmailSchema` (`src/app/api/emails/route.ts`) in **your fork** to accept a display name and parse the domain out of it — then `fromHeader()` in `lib/email.ts` can stop stripping it.
2. Redeploy. The server refuses to start, with a clear message in the Deploy Logs, if `RESEND_BASE_URL` isn't an `http://` or `https://` URL ending in `/api` (no trailing slash), or if the key doesn't start with `frs_`.
3. Open `/dev` as an admin. The Analytics header should say **Email: FreeResend**. Click **Send test email**. It sends a short message to your admin email and shows the result or the error.
4. **If the test fails with a connection error:** check that `freeresend` is in the same project and environment and is **Active**, that `HOSTNAME=0.0.0.0` and `PORT=3000` are set on it, and that the service name is exactly `freeresend`. Older Railway projects have an IPv6-only private network; if the web service still can't connect, set `HOSTNAME=::` on `freeresend` instead (it then listens on IPv6 and IPv4) and redeploy it.

### 5c-7. Testing while SES is in the sandbox

New SES accounts start in a **sandbox**: they can only send **to verified addresses**, up to 200 emails a day.

1. In the SES console (same region), open **Identities → Create identity → Email address**, enter your own email address, and click the link AWS sends you.
2. Send the test email from `/dev` again. It should arrive.
3. Emails to anyone else fail until production access is approved. Signups, purchases and other actions still complete; only the email is missing.

> **Where the real reason is.** FreeResend does not pass SES's message back to callers: anything SES rejects is caught and returned as a flat `{"error":"Internal server error"}` (HTTP 500), which PROD4ME logs as `FreeResend error: error: Internal server error`. The actual text — e.g. `Email address is not verified. The following identities failed the check: …` — is only in the **`freeresend` service's own logs** (Railway **Deploy Logs**, or `docker compose logs freeresend` locally). Check there first whenever a send fails for no visible reason.

### 5c-8. Request SES production access

1. In the SES console, open **Account dashboard → Request production access**.
2. Fill in:
   - **Mail type:** Transactional.
   - **Website URL:** your `APP_URL`.
   - **Use case description**, for example:
     > PROD4ME is a beat marketplace. We send only transactional email to users who signed up on our site: account email verification, password resets, purchase receipts, sale notifications and offer notifications. We don't send marketing email or use purchased lists. Bounces are kept low because every address is checked at signup (syntax, domain and MX records, disposable domains), and accounts must verify their email by clicking a link before they receive other email. Users can turn off offer and sale notifications in their settings.
3. Approval usually takes about a day, and AWS may ask follow-up questions by email. Until it's approved, keep using Resend for real users (see 5c-9).

### 5c-9. Switching back to Resend

On the `prod4me` web service, delete `RESEND_BASE_URL`, set `RESEND_API_KEY` back to the Resend key (`re_...`), set `EMAIL_FROM` to the Resend-verified address, and redeploy. No code changes are needed. `/dev` shows **Email: Resend** again.

### 5c-10. Updating FreeResend

Upstream changes never reach you automatically. To update on purpose:
1. On GitHub, open your fork and read the upstream commits since the one you noted in 5c-1, especially changes to `database.sql`, `Dockerfile` and the API routes. Then click **Sync fork**.
2. If `database.sql` changed, apply only the new parts to `freeresend-db` with `railway connect freeresend-db` (step 5c-2). Don't re-run the whole file over existing data without reading it first.
3. Railway redeploys `freeresend` from your fork. Note the new commit hash, then click **Send test email** in `/dev`.

### 5c-11. Troubleshooting

FreeResend's own README has a troubleshooting section; the entries below merge it with the failures actually hit wiring this up. Errors surface in PROD4ME as `FreeResend error: …` in the server logs (with email addresses replaced by `[address]`) and in the **Send test email** result on `/dev`.

**`Invalid request data` (HTTP 400) on every send**
FreeResend validates the request body with zod and does **not** accept the same shapes Resend does: `to` must be an **array**, and `from` must be a **bare address** with no display name. Resend accepts a string `to` and `PROD4ME <…>`, so code written against Resend fails on every send here. `lib/email.ts` normalises both; `scripts/email-provider.test.ts` checks the outgoing body against the same rules, so run `node --test scripts/email-provider.test.ts` after touching it.

**`From email must be from domain: mail.prod4me.studio`**
`EMAIL_FROM`'s domain doesn't match the domain the API key belongs to. FreeResend derives the sending domain with `from.split("@")[1]`, so a display name that slipped through would also land here (it reads the domain as `mail.prod4me.studio>`). Each API key is tied to one domain.

**`Domain not verified` (HTTP 400)**
The domain is in FreeResend but SES hasn't verified it yet. Add the DNS records from 5c-5 and click **Check Verification** until it flips. Nothing sends before that — including locally.

**`Email address is not verified. The following identities failed the check: …`**
SES is still in the sandbox: it only sends to addresses you've verified. Verify the recipient (5c-7) or get production access (5c-8). PROD4ME logs this with the address stripped.

**`Internal server error` (HTTP 500) — the catch-all**
FreeResend turns every non-validation failure into this, SES rejections included, so the message tells you nothing by itself. Read the `freeresend` service's own logs (`docker compose logs freeresend`, or Railway **Deploy Logs**) for the SES error behind it: sandbox restrictions, bad AWS credentials, a wrong `AWS_REGION`, or a throttled send.

**Adding a domain returns `Internal server error`, and the logs say `The security token included in the request is invalid`**
`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` are missing, wrong, or the access key has been deactivated — FreeResend calls SES the moment you add a domain. This is the first failure you hit if you start the service before doing 5c-3. Fix the credentials on the service and add the domain again.

**Failures logged as `FreeResend error: error: send failed`**
The error body had no readable text at all. If you see this after changing `lib/email.ts`, check `providerErrorText()` still handles FreeResend's `{ error, details }` shape — the resend package passes that body straight through, and it carries neither `name` nor `message`.

**`Invalid API key` (HTTP 401)**
Copy the **whole** key from the green message when you create it — `frs_keyId_secretPart`, three parts separated by underscores — not the masked version in the table. A missing or malformed `Authorization` header gives `Missing authorization header` instead.

**`The server does not support SSL connections`**
FreeResend's `src/lib/database.ts` hardcodes `ssl: { rejectUnauthorized: false }`, so it always tries SSL. Hosted Postgres (Railway) is fine; a plain local Postgres is not. Add `?sslmode=disable` to its `DATABASE_URL` — in `pg` the connection-string setting wins over that hardcoded option. The local compose service already does this.

**`trigger "update_users_updated_at" for relation "users" already exists`**
`database.sql` was loaded twice. It isn't idempotent (see 5c-2, note 4). Nothing is damaged; stop re-running it.

**Domain stuck at `pending`**
DNS propagation takes 5–30 minutes. Check the records resolve — `dig TXT _amazonses.mail.prod4me.studio` and `dig CNAME <selector>._domainkey.mail.prod4me.studio` — and watch for a provider that appends your domain to the record name (enter `_amazonses.mail`, not the full name).

**SES permission errors (`AccessDenied`, `not authorized to perform ses:…`)**
The IAM policy is missing an action. DKIM setup needs `ses:VerifyDomainDkim` and `ses:GetIdentityDkimAttributes` specifically — they're easy to leave out and the domain then never gets DKIM records. Use the policy in 5c-3 as written.

**`/dev` says "Email: Resend" when you expect FreeResend**
`RESEND_BASE_URL` isn't set, or isn't set on the service you redeployed. `lib/email.ts` reads it when the module loads, so the process has to restart to pick up a change.

**Connection refused / timeout reaching `freeresend.railway.internal`**
See 5c-6, step 4: same project and environment, service named exactly `freeresend`, `HOSTNAME=0.0.0.0` and `PORT=3000` set, and `HOSTNAME=::` as the fallback on older IPv6-only Railway networks.

**Bounces aren't recorded**
Expected: SES delivers them to `/api/webhooks/ses`, which needs a public URL this setup deliberately doesn't have (5c-5, note 6). Watch bounce and complaint rates in the SES console instead.

---

## 6. Payments (Stripe, test mode)

1. In the Stripe dashboard, make sure **Test mode** is on.
2. **Developers → API keys**: copy the **Secret key** (`sk_test_...`) and set it as `STRIPE_SECRET_KEY`.
3. **Developers → Webhooks → Add endpoint**:
   - **Endpoint URL:** `https://prod4me.studio/api/webhooks/stripe` (your `APP_URL` + `/api/webhooks/stripe`)
   - **Events to send** (these are the events `app/api/webhooks/stripe/route.ts` handles):
     - `checkout.session.completed`
     - `checkout.session.expired`
     - `charge.refunded` (refunds made in the Stripe Dashboard are recorded like admin refunds, see 6b)
4. Open the new endpoint, reveal the **Signing secret** (`whsec_...`), and set it as `STRIPE_WEBHOOK_SECRET`.
   This is **not** the same as the `whsec_...` the Stripe CLI prints for `stripe listen` on your computer. Each endpoint has its own secret.

While the key starts with `sk_test_`, the purchase modal and the offer Pay screen show: *"Payments are in test mode. No real money is charged. Use card 4242 4242 4242 4242, any future date, and any CVC."* The notice disappears automatically with a live key.

---

## 6b. Stripe Connect (paying producers)

When an artist buys a beat, Stripe pays the producer automatically and PROD4ME keeps a platform fee:

- **Destination charges through Checkout.** The artist pays PROD4ME. Stripe transfers the payment to the producer's **connected account** and sends `PLATFORM_FEE_PERCENT` of it back to PROD4ME as an **application fee**. Accepted offers are split the same way, using the final paid amount.
- **Producers onboard on Stripe's own pages** (Accounts v2, Express dashboard). Stripe collects their identity and bank details; PROD4ME never sees or stores them.
- **Stripe's processing fee comes out of PROD4ME's share**, not the producer's. Keep `PLATFORM_FEE_PERCENT` comfortably above Stripe's fee (about 2.9% + 30¢ per US card payment). At 0% or a very low fee, PROD4ME loses money on every sale.
- Producers without active payouts can still publish **free** beats. Paid beats, Buy and Make offer stay locked until their payouts are active, and artists see "This producer isn't accepting payments yet."

> Stripe-hosted onboarding only works with an **https://** `APP_URL`, even in test mode. Test it on Railway (or through an HTTPS tunnel), not on `http://localhost`.

### 6b-0. Testing payouts and checkout locally (HTTPS tunnel)

To exercise the full payouts → checkout flow on your own machine:

1. Start the app: `pnpm dev` (port 3000).
2. Open a tunnel to it: `cloudflared tunnel --url http://localhost:3000` (or `ngrok http 3000`) and copy the printed `https://…` URL.
3. Set `APP_URL` to that tunnel URL in `.env.local` and restart `pnpm dev`.
4. `POST /api/payouts/onboard` now returns a working Stripe link. Complete the onboarding — in test mode Stripe offers "use test phone number"/"use test account" shortcuts so the form is dummy data.
5. Buy a paid beat with card `4242 4242 4242 4242` and confirm the license + receipt.

Without completed onboarding, a producer's destination account can't receive transfers: checkout for their beats returns "The producer is still finishing their payout setup — try again soon." (the app maps Stripe's capability error to that message).

### 6b-1. Enable Connect (test mode)

1. In the Stripe Dashboard, keep **Test mode** on and open **Connect** (or **Settings → Connect**). Click **Get started**.
2. Complete the **platform profile** as a **marketplace**: buyers pay PROD4ME, and PROD4ME pays the sellers (producers). When asked:
   - **Who pays Stripe fees:** the platform.
   - **Who is responsible for losses** (refunds and chargebacks the producer can't cover): the platform. Review and accept this responsibility; the app creates accounts with `losses_collector: application`.
   - **Dashboard for connected accounts:** Express.
3. Optional: **Settings → Connect → Branding** to set the name, icon and color producers see during onboarding and in their Express dashboard.

### 6b-2. Create the Connect event destination

Producers' payout status is kept current by a second webhook with its own secret. It receives Accounts v2 **thin** events: small notifications with only the event type and the account ID, after which the app fetches the account from Stripe.

1. Open **Developers → Webhooks** (Workbench) and click **Create an event destination** (or **Add destination**).
2. **Payload style:** **Thin**.
3. **Events:** search for `v2.core.account` and select:
   - `v2.core.account[requirements].updated`
   - `v2.core.account[configuration.recipient].capability_status_updated`
   - optional: `v2.core.account.updated`, `v2.core.account.closed`

   If Stripe asks where the events come from, choose the option that lists these `v2.core.account…` events.
4. **Destination type:** Webhook endpoint. **Endpoint URL:** `https://prod4me.studio/api/webhooks/stripe-connect` (your `APP_URL` + `/api/webhooks/stripe-connect`).
5. Open the new destination, reveal its **Signing secret** (`whsec_...`) and set it on the `prod4me` web service:
   ```env
   STRIPE_CONNECT_WEBHOOK_SECRET=whsec_...
   PLATFORM_FEE_PERCENT=10
   ```
   This is a different secret from `STRIPE_WEBHOOK_SECRET` (the payment webhook in step 6). With `STRIPE_SECRET_KEY` set, the server refuses to start without `STRIPE_CONNECT_WEBHOOK_SECRET`. `PLATFORM_FEE_PERCENT` is optional (default 12, allowed 0–50); a value outside that range also stops the server at startup. The live fee is edited in the dev panel (**Platform fee** section) and stored in the database — this variable is only the fallback when no value has been saved there yet.
6. Make sure the **payment** webhook from step 6 also sends `charge.refunded`.
7. Redeploy.

### 6b-3. Create the payout event destination

Payouts — automatic ones from Stripe's schedule and manual cash-outs alike — are tracked by a **third** webhook. Payouts don't trigger Accounts v2 (thin) events; they only trigger classic `payout.*` events, and they happen **on connected accounts**, so the destination needs the scope **Connected accounts**.

1. In **Developers → Webhooks** (Workbench), click **Create an event destination** again.
2. **Payload style:** **Classic** (the full event JSON, not thin notifications).
3. **Events from:** **Connected accounts**.
4. **Events to send** (these are the events `app/api/webhooks/stripe-connect-payouts/route.ts` handles):
   - `payout.created`
   - `payout.updated`
   - `payout.paid`
   - `payout.failed`
   - `payout.canceled`
5. **Destination type:** Webhook endpoint. **Endpoint URL:** `https://prod4me.studio/api/webhooks/stripe-connect-payouts` (your `APP_URL` + `/api/webhooks/stripe-connect-payouts`).
6. Reveal the **Signing secret** (`whsec_...`) and set it next to the other Stripe variables:
   ```env
   STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET=whsec_...
   ```
   With `STRIPE_SECRET_KEY` set, the server refuses to start without it too. Webhooks don't move money — they report it; these events keep each producer's payout history, notifications and status current.
7. Optional: set the platform fee and the minimum paid price in the dev panel (**Platform fee** section). Default: 12% fee, $5 minimum. The fee applies to new checkouts only.

### 6b-4. Test producer onboarding (test data)

1. Log in as a **producer** and open **Dashboard**. The **Payouts** card shows **Not set up**.
2. Click **Set up payouts**. You're sent to Stripe's onboarding page. Use Stripe's test values:
   - Phone: `000 000 0000`, SMS code `000000`
   - Date of birth: `01/01/1901` (always verifies)
   - SSN: `000-00-0000` (or last four `0000`)
   - Address line 1: `address_full_match`
   - Bank account: routing `110000000`, account `000123456789`
3. When you finish, Stripe sends you back to the dashboard (`/?view=dashboard&payouts=return`). The card checks the status with Stripe and should show **Active** within a few seconds. If it shows **Pending review**, wait for the webhook (or reload); **Action needed** means Stripe wants more information, so click **Continue setup**.
4. In Stripe, **Connect → Accounts** now lists the producer's account.
5. Back in the app, **Open Stripe dashboard** opens the producer's Express dashboard (payouts, bank account, tax info). If Stripe doesn't support that link for the account, the button hides itself.
6. Upload a **paid** beat as this producer. It should publish. A second producer who hasn't set up payouts sees **Set up payouts to sell paid beats** instead, and can still publish free beats.

### 6b-4a. Testing payouts on localhost

Stripe hosts onboarding and sends the producer back to a return URL, so the flow needs a reachable `APP_URL`. Two ways to exercise it on a dev machine:

**Real onboarding through a tunnel (closest to production).** `http://localhost:3000` is accepted as `APP_URL` outside production, and Stripe is left to decide. If it refuses the return URL, the app says so and tells you to tunnel instead of failing with "try again in a moment". Run an HTTPS tunnel (ngrok, cloudflared — the Stripe CLI's `listen` does not tunnel inbound pages), point `APP_URL` at the `https://` address, restart dev, and follow 6b-4 with the test values above.

**Dev panel shortcut (no Stripe, no tunnel).** `/dev` → **Payouts (dev)** lists accounts with their payout state and these per-producer actions:

| Action | What it does |
|---|---|
| **Verify email** | Marks the email verified. Payout setup is gated on a verified email, and in dev the verification mail only goes to the console. |
| **Enable payouts** | Sets `ACTIVE` with a fake `acct_dev_…` id. Enough to publish and list **paid** beats. |
| **Create real Stripe test account** | The only action that calls Stripe — creates a genuine test connected account. |
| **Reset** | Back to `NOT_STARTED`, clearing the account id. |

> **"Enable payouts" does not make checkout work.** Paid checkout sends `transfer_data.destination` to Stripe, and Stripe rejects an account it doesn't know — so a fake id gets you past the publish gate only. To take a test payment end to end, do real onboarding through a tunnel.

The section is hidden unless the dev tools are on (`NODE_ENV !== "production"`, or `DEV_PANEL=1`) **and** you're an admin, and every action is re-checked server-side in `app/api/dev/payouts/route.ts`.

### 6b-5. Test a purchase end to end

1. As an **artist**, buy the paid beat with card `4242 4242 4242 4242`.
2. In Stripe (test mode), open **Payments** → the new payment:
   - **Application fee:** `PLATFORM_FEE_PERCENT` of the price (e.g. $2.50 on $25.00).
   - **Transfer** / **Destination:** the producer's connected account, for the price minus the fee.
3. Open **Connect → Accounts → the producer → Activity/Balances** and check that the transfer arrived.
4. In the app: the producer's **Payouts** card shows the earnings ("Earned this month"), the beat's **Insights** says "You earned $X after the PROD4ME fee", and the sale email shows "You earned".
5. Repeat with an offer: artist offers → producer accepts → artist pays. The split uses the accepted amount.

### 6b-6. Test payouts: balance, schedules and cash out (test data)

After the producer has a balance (from 6b-5's purchase, which transfers their share to their connected account):

1. **Balance.** The producer's Payouts card shows **Available now** and **Pending**. Recent sales sit in Pending for a few days (Stripe's rolling availability) before they can be cashed out.
2. **Bank account.** The card shows the bank name and `•••• 1234` from Stripe's summary — the app never sees account numbers. **Change bank account** opens Stripe's hosted update page (use the test values below again).
3. **Schedules.** The card offers **Daily (automatic)**, **Weekly on Mondays (automatic)**, and **Manual (I'll cash out)**.
   - On **Daily/Weekly**, Stripe pays the available balance out on its own schedule. Every payout still appears in **Payout history** because the `payout.*` webhook records it.
   - Switch to **Manual**, then **Cash out** → Confirm. The payout shows as **Pending**, then **In transit**, then **Paid** through the webhook (test mode moves fast; you can also click **Pay out** in Stripe's Dashboard under Connect → the account → Balances to force it).
4. **Failed payouts.** During onboarding (or in the change-bank flow), enter one of Stripe's failure-test accounts — routing `110000000`:
   - account `000111111116` → payout fails with `no_account`
   - account `000111111113` → `account_closed`
   - account `000222222227` → `insufficient_funds`
   - account `000333333335` → `debit_not_authorized`
   - account `000444444440` → `invalid_currency`
   - account `000888888883` → **not eligible for instant payouts** (the normal test account, `000123456789`, is fine)
   
   Expected: the payout turns **Failed** with the reason in the producer's Payout history and inbox, the producer gets the payout-failed email (unless **Sales emails** are off in Settings), the bank shows **Needs attention**, and the card prompts them to update their bank account (payouts status becomes **Action needed**).
5. **Instant payouts.** Only with `INSTANT_PAYOUTS_ENABLED=1` (and after the platform's instant payout daily limit is enabled in Stripe). The cash-out dialog shows the **Instant** option with Stripe's fee note; on the `000888888883` test bank it's hidden. Unset the flag and the option disappears entirely.
6. **Optional payout hold.** Set `PAYOUT_DELAY_DAYS=2` and switch to an automatic schedule: funds then take two extra days to become available, giving a refund time to land before the money leaves. Tradeoff: producers get paid slower; PROD4ME carries less refund risk. Unset it to return to Stripe's default.
7. **Refund after a cash-out.** Cash out the whole available balance, then refund the purchase (6b-7). The producer's balance goes negative: the card shows "You owe $X from a refund" and cash out stays blocked until new sales cover it.

### 6b-7. Test a refund

1. Open `/dev` as an admin → **Analytics → Payments**. Click **Refund** on the test purchase, then **Confirm refund**.
2. Expected:
   - In Stripe, the payment shows **Refunded**, the **transfer is reversed** and the **application fee is refunded**. Both the producer's share and PROD4ME's fee go back to the buyer.
   - In the app, the row shows **Refunded**, the artist no longer has the license (downloads stop), and the sale no longer counts toward revenue, earnings, receipts, leaderboard purchase points or analytics. An exclusive license goes back on sale.
3. Refunds made directly in the Stripe Dashboard are recorded the same way through `charge.refunded`. Choose **Reverse transfer** and **Refund application fee** there too, or the platform covers the producer's share. Only **full** refunds are recorded automatically.

### 6b-8. Going live

1. **Activate** the Stripe account (business details, bank account for PROD4ME's own payouts).
2. Turn **Test mode** off and complete the Connect platform profile in **live** mode as well (6b-1).
3. Switch to live keys: set `STRIPE_SECRET_KEY=sk_live_...`. The test-mode notices disappear automatically.
4. **Recreate all three webhooks in live mode**, each with its new secret:
   - the payment endpoint (`/api/webhooks/stripe`, step 6) → `STRIPE_WEBHOOK_SECRET`
   - the Connect event destination (`/api/webhooks/stripe-connect`, 6b-2) → `STRIPE_CONNECT_WEBHOOK_SECRET`
   - the payout event destination (`/api/webhooks/stripe-connect-payouts`, 6b-3) → `STRIPE_CONNECT_PAYOUT_WEBHOOK_SECRET`
5. **Producers must onboard again in live mode.** Test connected accounts don't carry over to live mode, and neither do payout schedules — producers reconnect and pick their schedule again. Before switching, reset every producer's test account in the database, then redeploy:
   ```sql
   UPDATE "User" SET "stripeAccountId" = NULL, "payoutsStatus" = 'NOT_STARTED', "payoutSchedule" = 'DAILY' WHERE "stripeAccountId" IS NOT NULL;
   DELETE FROM "Payout";
   ```
   (Run them with `railway connect pgvector`.) Until a producer sets up payouts again, their paid beats show "This producer isn't accepting payments yet." — and their payout history starts empty in live mode.
6. Make one small real purchase and refund it to confirm the live setup.

---

## 7. After the first deploy

### 7a. Check the deploy

1. Open the `prod4me` service's **Deployments** tab. The newest deploy should be **Active**.
2. Visit `https://prod4me.studio/api/health`. You should see `{"ok":true,"db":true}`.

### 7b. Run the backfill scripts once

These rebuild the recommendation vectors and the beat counters from existing data. They only need the database. Railway's private database address isn't reachable from your computer, so the commands use the database's **public** URL.

```bash
# install and log in to the Railway CLI (once)
npm install -g @railway/cli
railway login

# in the repo folder: link to the project (choose the project and the production environment)
railway link

# run both scripts with the pgvector service's variables, pointing DATABASE_URL at the public URL
railway run --service pgvector -- sh -c 'DATABASE_URL="$DATABASE_PUBLIC_URL" node scripts/backfill-beat-vectors.ts'
railway run --service pgvector -- sh -c 'DATABASE_URL="$DATABASE_PUBLIC_URL" node scripts/backfill-beat-counters.ts'
```

On Windows, run these in **Git Bash**. In PowerShell, use this instead:

```powershell
$env:DATABASE_URL = (railway variables --service pgvector --json | ConvertFrom-Json).DATABASE_PUBLIC_URL
node scripts/backfill-beat-vectors.ts
node scripts/backfill-beat-counters.ts
Remove-Item Env:DATABASE_URL
```

On a brand-new database with no beats, both scripts finish immediately. That's expected.

### 7c. Create your admin account

1. Sign up on the site with an email listed in `ADMIN_EMAILS`.
2. Click the verification link in the email (this also confirms Resend works).
3. The sidebar now shows **Dev panel**, with the Analytics area. Dev tools such as the seeder stay hidden in production unless you set `DEV_PANEL=1`.

### 7d. Test the storage setup

This checks presigned uploads, presigned downloads, and the media redirect against the real buckets:

1. **Upload (presigned PUT):** in Settings → Edit profile, upload a profile picture. It should save without errors. If the browser console shows a CORS error, go back to step 2b.
2. **Media redirect:** right-click the avatar, choose "Copy image address" (it looks like `https://prod4me.studio/api/media/avatars/...`), then:
   ```bash
   curl -sI "https://prod4me.studio/api/media/avatars/<...>"
   # expect: HTTP/2 302, cache-control: public, max-age=3000, location: https://<bucket host>/...
   curl -sL -o /dev/null -w "%{http_code} %{content_type}\n" "https://prod4me.studio/api/media/avatars/<...>"
   # expect: 200 image/...
   curl -s -o /dev/null -w "%{http_code}\n" "https://prod4me.studio/api/media/audio/anything.mp3"
   # expect: 404 (audio is never served by this route)
   ```
3. **Upload audio and artwork:** as a producer, upload a beat. Both files should reach 100%.
4. **Playback (presigned GET):** the beat plays in the feed.
5. **License download (presigned GET with attachment):** buy the beat as an artist (step 8) and download the license file.

If uploads fail with `SignatureDoesNotMatch` or the wrong host, check `R2_ENDPOINT` (the account-specific `https://<accountid>.r2.cloudflarestorage.com`), the token credentials, and the bucket names in `R2_PRIVATE_BUCKET` / `R2_PUBLIC_BUCKET`.

---

## 8. Smoke test checklist

Use two browsers, or one normal and one private window, so you have a producer account and an artist account.

- [ ] Signup email check: `name@gmial.com` suggests `name@gmail.com`; a made-up domain and a throwaway address (e.g. `@mailinator.com`) are rejected
- [ ] Sign up and verify the email (link arrives; the pending screen moves on by itself)
- [ ] Log out, then log in with **email**, then with **username**
- [ ] Producer: **Dashboard → Payouts → Set up payouts**, finish Stripe's test onboarding, and the card shows **Active** (6b-4)
- [ ] Producer: upload a beat (audio and artwork both reach 100%)
- [ ] A producer without payouts can publish a free beat but not a paid one; artists see "This producer isn't accepting payments yet." on that producer's paid beats
- [ ] Feed loads; the beat plays; staying on it for 3+ seconds counts a stream (check Insights)
- [ ] Artwork and avatars load. Their addresses start with `/api/media/` (right-click → copy image address)
- [ ] Like and comment on a beat
- [ ] Artist makes an offer → producer counters → artist accepts → **Pay** with `4242 4242 4242 4242` → the license appears in the artist's library → license download works
- [ ] In Stripe, that payment shows the **application fee** and a **transfer** to the producer's connected account; the producer's Payouts card shows the earnings
- [ ] Producer: the Payouts card shows **Available now / Pending**, the bank's last 4 digits, and the schedule choice (6b-6); switching to **Manual** enables **Cash out**
- [ ] Producer: a cash-out appears in **Payout history** as Pending, then Paid; a failed test payout (bank `000111111113`) shows the reason, the inbox notification, and the "update your bank account" prompt
- [ ] Admin: `/dev` → Analytics → Payments → **Refund** the test purchase → Stripe shows the transfer reversed and fee refunded; the license download stops
- [ ] The test-mode notice shows in the purchase modal and on the Pay screen
- [ ] After paying: the artist gets one receipt email, and the producer gets one sale email (both say "Test mode: no real money was charged.")
- [ ] Offer emails arrive for new, countered, accepted, and declined offers; turning off **Settings → Email notifications → Offer updates** stops them
- [ ] Settings → Receipts lists the purchase; **View** opens `/receipts/…`, which prints cleanly (try Print → Save as PDF)
- [ ] Message between the two accounts (new messages appear within a few seconds)
- [ ] Follow the producer from the artist; the beat shows in the **Following** feed
- [ ] Leaderboard page loads
- [ ] Dev panel → Analytics loads for the admin account (non-admins get a 404 at `/dev`)
- [ ] Dev panel → Analytics shows **Email: Resend** (or **FreeResend**); **Send test email** delivers to your admin address
- [ ] Forgot password → reset email arrives → reset works
- [ ] Open `cron-expire-offers` in Railway, click **Run now**, and check its log shows `{"expired":…,"rateLimitsDeleted":…}`
- [ ] `/terms`, `/privacy`, `/robots.txt`, and an unknown URL (404 page) load

---

## 9. Updating later

- **Deploy a change:** push (or merge a pull request) to the production branch. Railway builds it, runs `pnpm db:deploy` (new migrations) in the pre-deploy step, waits for `/api/health` to pass, and then switches traffic. The old deploy keeps serving until then.
- **Schema changes:** create migrations locally with `pnpm exec prisma migrate dev --name <change>` and commit the new folder under `prisma/migrations/`. Never edit a migration that has already been deployed.
- **Read the logs:** `prod4me` → **Deployments** → click a deployment:
  - **Build Logs:** install and `next build` output (type errors show here, since the build no longer ignores them).
  - **Deploy Logs:** pre-deploy output (`prisma migrate deploy`) followed by the server's output. A missing-variable error from the startup check appears here.
  - The service's **Logs** / **Observability** tab shows live output from the running server. Anything written to stdout is visible to everyone with access to the project, so never log secrets.
- **Roll back:** **Deployments** → find the last good deployment → **⋮ menu → Rollback**. This restores that build and its variables. It does **not** undo database migrations, so if a migration caused the problem, fix it with a new migration rather than editing the old one.
- **Change a variable:** edit it in the **Variables** tab and click **Deploy** to apply. Railway redeploys with the new value.
