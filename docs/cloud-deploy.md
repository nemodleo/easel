# Deploying Easel Cloud

Easel Cloud (the always-on share) runs on one Worker, one D1 database and one R2 bucket. Nothing in this repo deploys it; these are the steps for whoever runs it, in order.

| Piece | What it is | Source | Default address |
| --- | --- | --- | --- |
| Worker | Sign-in, the owner API, the guest API, the dashboard, admin, reports, the hourly cleanup | `cloud/src/worker.mjs` | `https://cloud.easel.d-t-it.com` |
| D1 `easel-cloud` | Accounts, sessions, tokens, canvas metadata, waiting comments (ciphertext), reports, the audit log, rate limits | `cloud/migrations/` | — |
| R2 `easel-cloud-blobs` | Uploaded files (all ciphertext; the Worker chooses the object names) | — | No public access |
| Link page | The page guests open (the same page as live share, `#c.…` links) | `dist/live/shell/` | `https://easel.d-t-it.com/live/` |

## 0. Run it locally first

```bash
npm ci
npm run build
npm run cloud:dev            # wrangler dev --local: local D1 and R2, a fake Google issuer, mail to the console
EASEL_CLOUD=http://localhost:8787 npx easel-canvas
```

`cloud:dev` needs the Wrangler CLI on your `PATH` (or `WRANGLER` set to it). `cloud/dev.mjs` passes the fake issuer's addresses (`GOOGLE_ISSUER`, `GOOGLE_AUTH_URL`, `GOOGLE_TOKEN_URL`, `GOOGLE_JWKS_URL`) with `--var` only. Never put these four in `wrangler.toml` or in the production secrets: with them set, the Worker trusts that issuer instead of Google.

## 1. Create the Cloudflare resources

```bash
cd cloud
npx wrangler d1 create easel-cloud                 # write the database_id it prints into wrangler.toml
npx wrangler r2 bucket create easel-cloud-blobs
npx wrangler d1 migrations apply DB --remote
```

- Replace `database_id` in `wrangler.toml` with your own (the one committed is this project's database).
- Do not turn on public access for the R2 bucket (r2.dev or a custom domain). Files leave only through the Worker.
- `custom_domain = true` in `routes` creates the DNS record and the certificate for `cloud.easel.d-t-it.com`. A second-level name is outside the free Universal SSL, so the custom domain issues its own certificate (free).

## 2. Google sign-in client

Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application).

- Authorized redirect URI: only `https://cloud.easel.d-t-it.com/auth/callback`.
- Scopes: `openid email` (exactly what the Worker asks for). No name or picture is requested. There are no sensitive scopes.
- Until the OAuth consent screen is moved to "In production", only test users can sign in.
- The client ID is not secret: put it in `GOOGLE_CLIENT_ID` in `wrangler.toml`. The client secret goes in as a secret (below).

Sign-in from the app needs no extra registration. Easel waits on `127.0.0.1:<port>/cb`, and after the Google sign-in the Worker sends a one-time code to that address (PKCE). Google only knows the Worker's callback.

## 3. Secrets

```bash
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put ADMIN_EMAILS        # comma-separated Google addresses; read again on every request
npx wrangler secret put RATE_SALT           # any long random string (openssl rand -base64 32)
# Only to send real mail
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put MAIL_FROM           # e.g. Easel Cloud <cloud@d-t-it.com>
```

To send mail, set `MAIL_PROVIDER` in `wrangler.toml` to `"resend"` and add Resend's SPF and DKIM records to the domain of `MAIL_FROM`. With `"console"`, mail only goes to the Worker's log.

## 4. Deploy

```bash
npx wrangler deploy
```

After deploying, check that:

- `https://cloud.easel.d-t-it.com/api/config` returns JSON.
- `/dashboard` sends you to Google sign-in. After signing in, a new account is Free.
- With an address in `ADMIN_EMAILS` you can open `/admin` and raise that account to Cloud (a reason is required and logged).
- Responses carry `Content-Security-Policy`, `Strict-Transport-Security` and `Referrer-Policy: same-origin`.
- Workers → easel-cloud → Triggers shows the cron at minute 7 of every hour.

## 5. Rebuild the link page

The guest page is live share's link page. If your Cloud address differs from the default, rebuild it:

```bash
EASEL_LIVE_CLOUD=https://cloud.example.com npm run build
npm run site
```

The build writes the Cloud address into `config.js` and adds it to the link page's CSP `connect-src`. The Worker's `GUEST_URL` and `GUEST_ORIGIN` must match this link page's address (CORS on the guest API allows only that origin). Deploy in the order of [live-share-deploy.md](live-share-deploy.md).

Easel connects to `https://cloud.easel.d-t-it.com` by default. For another address, use `--cloud <url>` or `EASEL_CLOUD`.

## Limits

| What | Value | Where |
| --- | --- | --- |
| Cloud canvases | 20 | `cloud/src/util.mjs` `LIMITS` |
| One canvas | 100 MB, 4,000 files | 〃 |
| Whole account | 2 GB (uploads in progress included) | 〃 |
| One guest comment | 8 KB of ciphertext, 500 waiting per canvas | 〃 |
| Taken-down canvases | Deleted by the cron after 30 days; **Delete now** deletes at once | `KEEP_MS` |
| Reports and the audit log | Deleted by the cron after 1 year (a D1 trigger refuses to delete audit rows younger than a year) | `RECORD_MS`, `migrations/0002_*` |
| View counts | Per day, deleted after 30 days | `lifecycle.mjs` |
| Rate-limit counters | Deleted at the next hourly cleanup once their window (at most 1 hour) ends | `rate.until` |
| Browser sessions | 30 days, admins 8 hours | `SESSION_MS`, `ADMIN_MS` |
| Rate limits | Sign-in 30 per 10 minutes, token exchange 30 per 10 minutes, uploads 6,000 per hour, guest metadata 240 per minute, comments 20 per 10 minutes (per address and canvas), reports 10 per hour | D1 `rate` table |

Cloudflare's limits (free plan; they change, so check before deploying):

- A Workers request body is at most 100 MB. That is why canvases are uploaded file by file, and a file that grows past its declared size is cut off mid-stream.
- The Workers free plan allows 100,000 requests a day and 10 ms of CPU per request. Encryption happens in the browser and in Easel, so the Worker only moves bytes.
- D1 free: 5 GB of databases, 5 million rows read and 100,000 rows written a day.
- R2 free: 10 GB stored, 1 million Class A and 10 million Class B operations a month. Egress is free.
- Cron triggers are limited per account (5 on the free plan).

## Deletion and records

- The owner's **Delete now**, account deletion and the cron's 30-day cleanup really delete the R2 files and the D1 rows (canvases, waiting comments, tokens, sessions).
- The audit log is append-only (a D1 trigger refuses updates, and deletes of rows younger than a year). The cron deletes rows older than a year. Deleting an account leaves only its id in the log, not its email. Admin actions record the admin's email and the reason.
- Admins see metadata and names only. Contents cannot be opened without the key in the link's `#`. Opening a link attached to a report also requires a reason and is logged.

## Terms and privacy policy

`/terms` and `/privacy` are drawn from `cloud/src/legal.mjs` in Korean and English (the language is chosen as on the other pages: the saved choice from the language control, else `Accept-Language`). The Korean text governs.

- Every sentence in the policy must match what the code does. When retention, the data collected or the outside services change, edit `legal.mjs` in the same commit and raise `LEGAL_EFFECTIVE` in `util.mjs`. When the terms change, raise `TERMS_VERSION` too.
- Both sign-in entry points (the dashboard's sign-in page and the Easel popover when signed out) show, before going to Google, that signing in accepts the terms and acknowledges the privacy policy. At sign-in, if the account's `terms_version` differs from the current one, the version and the time (`terms_at`) are recorded and `terms-accepted` goes to the audit log. The admin entry (`/admin`) goes to Google without that line, so it records nothing.
- What the terms promise about notice ("posted 7 days ahead, 30 days' email for changes against users" and "30 days' email before the service ends") is not done by the code. The operator does it by hand.
- Set the effective date (`LEGAL_EFFECTIVE`) to the day it actually goes public.

## Not in v1

Payments and teams. Cloud is turned on by an admin by hand: users press **Request Cloud** in the app or the dashboard, and the request shows up in the admin's account list.
