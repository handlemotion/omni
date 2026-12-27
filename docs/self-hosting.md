# Self-hosting Wok

Status: draft. Each unit adds its required services, bindings, and variables here as it lands.

## What you need

- Node.js 26 (the exact version is in `.nvmrc`) and pnpm at the version in `package.json`
  `packageManager`. Node 25+ no longer ships corepack, so install pnpm directly
  (`npm install -g pnpm@<version>`).
- A Cloudflare account (Workers Paid for Queues and Durable Objects, R2).
- A Postgres database reachable from Cloudflare Hyperdrive and from the mail service.
- One always-on container host for `apps/mail` (we use Fly.io; any Docker host works).
- Any IMAP/SMTP mail host. Purelymail's admin API is optional.
- An Anthropic API key for triage (or a TypeSafe key for Jev).

## Local run

```bash
pnpm install
pnpm stack:up                         # Postgres, GreenMail, S3-compatible object store, s2-lite
cp packages/db/.env.example packages/db/.env
pnpm --filter @omni/db db:migrate     # create the schema
cp apps/mail/.env.example apps/mail/.env
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
```

Every checkout and worktree shares the one stack (compose project `omni`). If `stack:up` reports
that a container name such as `/omni-s2` is already in use, that container was created under
another project name: `docker rm -f` it and run `pnpm stack:up` again. A missing s2-lite
(`localhost:54380`) shows up as live-doc e2e tests timing out or failing with `doc.refused`.

## Database

Wok needs Postgres 16 or newer (the local stack runs 18). Migrations are plain SQL in
`packages/db/migrations`, applied in order by drizzle-kit:

```bash
DATABASE_URL=postgres://user:pass@host:5432/omni pnpm --filter @omni/db db:migrate
```

Run this before the first start and after every upgrade, before deploying the new Worker and
mail service. Migrations are additive-first, so the running version keeps working while they
apply. The database is an index of your mail host: if it is lost, re-sync rebuilds it.

## Variables

Filled in per unit: see each unit's `.env.example`.

| Variable                      | Used by                         | Required | Notes                                                                                |
| ----------------------------- | ------------------------------- | -------- | ------------------------------------------------------------------------------------ |
| `DATABASE_URL`                | migrations, mail service, tests | yes      | `postgres://` URL. The Worker reaches the same database via Hyperdrive.              |
| `BETTER_AUTH_SECRET`          | Worker (auth)                   | yes      | At least 32 random characters.                                                       |
| `BETTER_AUTH_URL`             | Worker (auth)                   | yes      | Public origin of the API.                                                            |
| `AUTH_TRUSTED_ORIGINS`        | Worker (auth)                   | no       | Comma-separated web/app origins allowed to call auth; `omni://` for iOS and desktop. |
| `AUTH_ALIAS_ORIGINS`          | Worker (auth)                   | no       | Comma-separated extra public origins (custom domains on the Worker); see below.      |
| `AUTH_PASSKEY_RP_ID`          | Worker (auth)                   | no       | WebAuthn relying party ID; defaults to the `BETTER_AUTH_URL` host.                   |
| `APP_NAME`                    | Worker (auth)                   | no       | Shown in passkey prompts; defaults to `Wok`.                                         |
| `GOOGLE_CLIENT_ID`            | Worker (auth)                   | no       | With `GOOGLE_CLIENT_SECRET`, turns on Google sign-in and Gmail connect.              |
| `GOOGLE_CLIENT_SECRET`        | Worker (auth)                   | no       | Secret. Set together with `GOOGLE_CLIENT_ID`, or neither.                            |
| `APPLE_CLIENT_ID`             | Worker (auth)                   | no       | With `APPLE_CLIENT_SECRET`, turns on Sign in with Apple.                             |
| `APPLE_CLIENT_SECRET`         | Worker (auth)                   | no       | Secret. Set together with `APPLE_CLIENT_ID`, or neither.                             |
| `APPLE_APP_BUNDLE_IDENTIFIER` | Worker (auth)                   | no       | Optional native iOS bundle ID for Sign in with Apple.                                |
| `SIGN_UP`                     | Worker (auth)                   | no       | `open` (default) or `invitation`: who may sign up.                                   |
| `MCP_CIMD_HOSTS`              | Worker (auth)                   | no       | Hosts whose OAuth client metadata agents connect with.                               |
| `PURELYMAIL_API_TOKEN`        | mail service                    | no       | Secret. Lets onboarding create domains, users and app passwords.                     |

### Mail service (`apps/mail`)

The mail service is the only process that speaks IMAP and SMTP. It works with any standards-based
host. CONDSTORE and IDLE are used when the server offers them; without them it falls back to
UID-list diffs and polling. On every connect it logs the server's capabilities
(`imap.capabilities`).

| Variable                     | Required | Default            | Purpose                                                                              |
| ---------------------------- | -------- | ------------------ | ------------------------------------------------------------------------------------ |
| `MAIL_SERVICE_HMAC_SECRET`   | yes      |                    | Signs Worker → mail service pings; same value in the Worker.                         |
| `DATABASE_URL`               | yes      |                    | Postgres the service writes the mail index to.                                       |
| `WORKER_URL`                 | yes      |                    | Base URL of the Worker; new mail is reported to `<WORKER_URL>/internal/mail-events`. |
| `MAIL_CREDENTIALS_KEY`       | yes      |                    | Keyring `k1:<base64 32 bytes>[,k0:...]`, current key first.                          |
| `S3_ENDPOINT`                | yes      |                    | S3 API endpoint: R2, MinIO, AWS, or the local gateway.                               |
| `S3_BUCKET`                  | yes      |                    | Bucket for raw mail, sanitized HTML and attachments.                                 |
| `S3_ACCESS_KEY_ID`           | yes      |                    | S3 key pair (for R2: an R2 API token with object read/write).                        |
| `S3_SECRET_ACCESS_KEY`       | yes      |                    |                                                                                      |
| `S3_REGION`                  | no       | `auto`             | Signing region; R2 uses `auto`.                                                      |
| `IMAGE_PROXY_URL`            | no       | `/api/image-proxy` | Worker image proxy that remote images in HTML go through.                            |
| `ATTACHMENT_URL`             | no       | `/api/attachments` | Worker route for inline `cid:` images.                                               |
| `PORT`                       | no       | `8788`             | HTTP port for `/health` and `/ping`.                                                 |
| `LOG_LEVEL`                  | no       | `info`             | `debug`, `info`, `warn`, or `error`. Logs are JSON on stdout.                        |
| `SYNC_INTERVAL_MS`           | no       | `300000`           | Sync interval for non-inbox folders (INBOX is live via IDLE).                        |
| `OUTBOX_INTERVAL_MS`         | no       | `30000`            | Outbox poll interval when no ping arrives.                                           |
| `NOTIFY_SWEEP_MS`            | no       | `60000`            | How often new-mail events the Worker never accepted are sent again.                  |
| `MAILBOX_CONCURRENCY`        | no       | `4`                | Mailboxes connecting or syncing at once.                                             |
| `PURELYMAIL_API_TOKEN`       | no       |                    | Purelymail admin API token. Unset: onboarding uses IMAP logins.                      |
| `PURELYMAIL_CREDIT_WARN_USD` | no       | `5`                | With the token: credit below this logs `hosting.credit_low`.                         |
| `GOOGLE_CLIENT_ID`           | no       |                    | Google OAuth client. With the secret, Gmail accounts connect.                        |
| `GOOGLE_CLIENT_SECRET`       | no       |                    | Secret. Set both or neither; one alone stops the service.                            |
| `GMAIL_SYNC_DAYS`            | no       | `7`                | Days of mail a Gmail account indexes from before it was connected; `0` is all of it. |
| `SENTRY_DSN`                 | no       |                    | Sentry DSN. Unset keeps error reporting off.                                         |
| `SENTRY_ENVIRONMENT`         | no       | `production`       | Sentry environment tag.                                                              |
| `DNS_RESOLVERS`              | no       | system resolvers   | `ip` or `ip:port` list used to find a domain's nameservers.                          |
| `DNS_NAMESERVER_PORT`        | no       | `53`               | Port nameservers are asked on. Change only for a test server.                        |
| `DNS_TIMEOUT_MS`             | no       | `2000`             | Per-query DNS timeout.                                                               |
| `MAIL_ALLOW_PLAINTEXT_HOSTS` | no       |                    | Hosts that may skip STARTTLS on 143/587. Loopback always may. Others must upgrade.   |
| `MAIL_ALLOW_PRIVATE_HOSTS`   | no       |                    | Hosts a member's IMAP/SMTP login may use although they resolve to a private address. |

A member's own IMAP/SMTP login must name a host on a public address, and a connection on a
non-TLS port (143, 587) must upgrade with STARTTLS. If your mail host is on a private network
(a LAN, a Docker network), list it in `MAIL_ALLOW_PRIVATE_HOSTS`, and in
`MAIL_ALLOW_PLAINTEXT_HOSTS` too if it offers no STARTTLS.

Generate the secrets with `openssl rand -hex 32` and `echo "k1:$(openssl rand -base64 32)"`.
Keep `MAIL_CREDENTIALS_KEY` only on the mail service. To rotate it, put the new key first
(`k2:<new>,k1:<old>`); stored credentials still decrypt by their key id.

On start the service connects every mailbox whose status is not `disabled` and resumes each
folder from its saved sync position. A signed ping, or the next sync interval, picks up
mailboxes added later.

The Worker and the mail service call each other over HMAC-signed HTTP (`@omni/crypto`, 60 s
window). The Worker pings `POST /ping` after writing to the outbox or adding a mailbox, and calls
`POST /provision/domain`, `POST /provision/mailbox` and `POST /dns/lookup` during onboarding,
and `POST /connect/google` and `POST /connect/google/disconnect` to connect
and disconnect a Google account; the mail
service posts batches of `message.created` events to the Worker after indexing new mail. Paths
and bodies are defined once in `packages/contracts`.

Objects are keyed by content hash under `<org id>/<mailbox id>/` (`raw/<sha256>.eml`,
`html/<sha256>.html`, `att/<sha256>`), so a re-sync rewrites the same keys. The local stack runs
[Versity S3 Gateway](https://github.com/versity/versitygw) on `localhost:7070` with the bucket
`omni-mail-dev` already created.

### First organization

Sign-up is open by default (`SIGN_UP=open`): anyone with a verified email signs up and
creates a workspace in onboarding, so a new install only needs `SYSTEM_MAIL_FROM` set (and its
domain onboarded to Cloudflare Email Sending, below) to send sign-in links. Anyone who reaches your install can then make a workspace on your AI key
and, with `PURELYMAIL_API_TOKEN`, your Purelymail account (on domains they prove they control).
For a private install set `SIGN_UP=invitation`: sign-up then needs a pending invitation, and an
install starts from the command line. In this order:

1. **Create the organization and its owner** with the same `DATABASE_URL` as the service:

   ```bash
   pnpm --filter @omni/db org:create --name "Acme" --owner you@example.com
   ```

   It creates the organization (keyed by slug, derived from `--name` unless you pass `--slug`),
   your user if missing, and your owner membership, then prints `{"orgId", ...}` as JSON.
   Running it again changes nothing and prints the same ids.

2. **Add mailboxes** (next section), using that `orgId` and `--owner you@example.com`.

3. **Sign in** with a magic link to the owner address. Owners and admins then invite everyone
   else from the app (Better Auth invitations); an invited person signs in by magic link with
   the invited address and accepts. With `SIGN_UP=invitation`, a magic-link request for an
   address with no account and no pending invitation gets the same answer as any other, but no
   email.

### Onboarding in the app

`/onboarding` in the web app sets up a workspace: its name, its domain, its mailboxes, and
invitations. An owner or admin whose workspace has no mailboxes is sent there after signing in.
A signed-in user without a workspace is sent there to create one; with `SIGN_UP=invitation`,
only people who already own a workspace may create another, and everyone else needs an invitation.

What the Domain and Mailboxes steps do depends on the mail service:

- **With `PURELYMAIL_API_TOKEN`:** the domain is added to that Purelymail account, and the app
  lists the DNS records to add (ownership TXT, MX, SPF, three DKIM CNAMEs, DMARC), each marked
  verified or waiting, with a re-check. Purelymail accepts the domain once the ownership record is
  in DNS. Each mailbox becomes a Purelymail user with a Wok app password. Wok never keeps the
  user's real password: it is random and thrown away, and the person sets their own in
  Purelymail if they want another mail app.
- **Without it:** the domain stays where it is. The app asks for the IMAP and SMTP servers
  (`host` or `host:port`; 993 and 465 use TLS from the start, other ports upgrade with STARTTLS
  when the server offers it) and a password per mailbox. The mail service checks each login over
  IMAP before storing it.

Either way the credentials are encrypted with `MAIL_CREDENTIALS_KEY` by the mail service, and the
mailbox starts syncing at once.

#### Domain ownership

Adding a domain opens a claim with a one-time TXT record, `_omni-challenge.<domain>`, whose
value the app shows once (only its hash is stored). The domain is locked to the first workspace
whose record shows up in the domain's DNS; until then several workspaces may wait on it, and a
claim expires after 7 days. Each workspace may hold 5 waiting claims. Subdomains of a locked
domain cannot be claimed by another workspace, and names that mix alphabets (a Cyrillic letter
in a Latin name) are refused.

The mail service reads records from the domain's own nameservers (it finds them through
`DNS_RESOLVERS`, then asks them directly on port 53), so a saved record verifies within seconds
instead of waiting out a public resolver's cache. The host it runs on needs outbound DNS (UDP and
TCP port 53).

Each check reads every record from the nameservers and says why one is not passing yet:
not found, found with another value (shown), an SPF record already there (merge our include into
it; the page shows the merged record), MX pointing at another host (mail moves when it changes),
or a CNAME at a name that needs another record. When the nameservers belong to a host the app
knows (Cloudflare, GoDaddy, Namecheap, Route 53 and others), it shows where to add records
there. While the DNS page is open the Worker re-checks on its own (5 s, 10 s, 30 s, then every
minute, for up to 30 minutes) through the `DOMAIN_WATCH` Durable Object, and pushes each result
over the realtime socket; "Check record" still checks at once.

"Set up automatically" (Domain Connect) needs templates published under your own domain and
onboarded by each DNS host; see `docs/domain-connect/README.md`. It stays hidden until
`DOMAIN_CONNECT_PROVIDER_ID` is set and the host confirms it has the template.

Keep the record after setup. The Worker's cron trigger re-checks every verified domain every six
hours; if the record is gone, sending from the domain pauses (the domain stays locked) and the
workspace's owners get an email, and again when it is back. Owners can release a domain or move
it to another workspace they run, once it has no mailboxes; every step is in the audit log
(`GET /api/onboarding/domains/:id/events`).

### Adding a mailbox from the command line

Mailboxes can also be added from the command line with the same `DATABASE_URL` and
`MAIL_CREDENTIALS_KEY` as the service. The owner must already be a member of the organization
(`org:create` above, or an accepted invitation). The app password is read from stdin so it never
lands in shell history:

```bash
# Any IMAP/SMTP host
printf '%s' "$APP_PASSWORD" | pnpm --filter @omni/mail mailbox:add \
  --org <org id> --address you@example.com --owner you@example.com \
  --provider imap --imap imap.example.com:993 --smtp smtp.example.com:465

# Purelymail: servers are known; optionally let its API create the app password
pnpm --filter @omni/mail mailbox:add --org <org id> --address you@example.com \
  --owner you@example.com --create-app-password      # needs PURELYMAIL_API_TOKEN
```

In the Docker image the same CLI is `node dist/mailbox-add.js` (for example
`docker run -i --rm --env-file apps/mail/.env omni-mail node dist/mailbox-add.js --org ...`).

It checks the IMAP login (`--no-verify` skips that), encrypts the credentials bound to the
mailbox id, stores the mailbox with an owner grant, and prints the mailbox id. Running it again
for the same address replaces the credentials. With `MAIL_SERVICE_URL` set it pings the running
service, which connects the mailbox immediately; otherwise it is picked up on the next sync
interval. `--kind shared` adds a shared inbox (read state stays per person; `\Seen` is never
changed on the server). A shared inbox gets a team with the owner on it; owners and admins add
and remove its members through `PUT`/`DELETE /api/mailboxes/<id>/members/<member id>`. Upgrading an install whose shared inboxes predate teams: run
`pnpm --filter @omni/db mailbox-teams:backfill` once after `db:migrate` (safe to repeat).

#### Connecting a Gmail account

Optional. A person's own Gmail connects over IMAP and SMTP with OAuth (XOAUTH2); Gmail has no app
password flow Wok uses. In the Google Cloud console, on the OAuth client the Worker signs in with
(or a new "Web application" client): add the scope `https://mail.google.com/` to the consent
screen, add the people who will connect as test users while the app is unverified (Google caps
an unverified app with this restricted scope at 100 users; going past that needs Google's
verification and a CASA assessment), and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on
the mail service. Only the mail service exchanges codes and holds the tokens: the refresh token is
encrypted with `MAIL_CREDENTIALS_KEY` like an app password. A person who revokes Wok's access in
their Google account sees the mailbox in `error` until they connect it again.

The same connection shows the account's Google calendars beside its inbox's, read only. For
them, enable the Google Calendar API in the client's Google Cloud project and add the scope
`https://www.googleapis.com/auth/calendar.events.readonly` to the consent screen (a sensitive
scope: an unverified app shows Google's warning, and a verified one needs it added to its
verification). With it the inbox shows the account's primary calendar. To show every calendar
the account has (shared ones, subscribed ones such as holidays), also add
`https://www.googleapis.com/auth/calendar.calendarlist.readonly` (sensitive too, so one more scope
in the same verification) and set `GOOGLE_CALENDAR=all` on the Worker. The Worker asks for the
first unless `GOOGLE_CALENDAR=off`; an account connected without a scope, or before it, keeps
working for mail and shows its calendars once it is connected again.

From the command line, with the service running and `MAIL_SERVICE_URL` set, add
`http://localhost:8790/callback` as an authorized redirect URI and run:

```bash
pnpm --filter @omni/mail google:connect --org <org id> --owner you@example.com
```

It prints Google's consent URL, catches the redirect on port 8790 (`--port` changes it) and hands
the code to the service, which connects the account as a personal mailbox.

Run from source: `pnpm --filter @omni/mail start` reads `apps/mail/.env`. Variables already set
in the environment win over the file.

Run in Docker (any host that keeps one container always on):

```bash
docker build -f apps/mail/Dockerfile -t omni-mail .
docker run -d --restart unless-stopped --env-file apps/mail/.env -p 8788:8788 omni-mail
curl localhost:8788/health
```

Run on Fly.io (what we use): `apps/mail/fly.toml` keeps one machine always on, with no auto-stop
and a health check on `/health`. Never scale past one machine: two would open duplicate IDLE
connections and race on the outbox.

```bash
flyctl apps create <your-app>
flyctl secrets import --app <your-app> < apps/mail/.env    # or set them one by one
flyctl deploy . --config apps/mail/fly.toml --app <your-app>
curl https://<your-app>.fly.dev/health
```

The mail service needs at least 512 MB of memory, and 1 GB (what `fly.toml` asks for) once
several mailboxes import at the same time: importing HTML mail peaks near 300 MB per mailbox. With
less, a first sync slows to about a message a minute and `/health` starts timing out.

Fly's GitHub deploy works the same with the repo root as working directory and this config path.
Run the database migrations (`pnpm --filter @omni/db db:migrate`) before deploying code that needs
them.

Set the Worker's `MAIL_SERVICE_URL` to `https://<your-app>.fly.dev`.

The container runs as a non-root user. Point your host's health check at `GET /health`. It
handles `SIGTERM` gracefully: in-flight syncs and actions finish and mailboxes log out.
Expose `/ping` only to your Worker.

### Worker (`apps/worker`)

One Cloudflare Worker serves the web app (`apps/web`), the API (`/api/*`), Better Auth
(`/api/auth/*`), the AI queue consumer and realtime, all on one origin. Wrangler builds the web
app before `dev` and `deploy` (`build` in `wrangler.jsonc`) and serves it as static assets; the
Worker code runs first only for `/api/*`, `/health`, `/internal/*`, and `/mcp` and
`/.well-known/*` (the MCP endpoint and its OAuth discovery), and any other unknown path
returns the app's `index.html` so deep links work. Its config is `apps/worker/wrangler.jsonc`;
every name and id there is a neutral default to replace with your own.

Bindings:

| Binding                                      | Kind                    | Setup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HYPERDRIVE`                                 | Hyperdrive              | `wrangler hyperdrive create omni --connection-string=postgres://... --origin-connection-limit=<n> --caching-disabled` (see "Connection budget" below), then put the id in `wrangler.jsonc`. Caching stays off: the app reads again right after each write, and a cached read would answer with the rows from before it. Locally, `localConnectionString` is the stack's Postgres.                                                                                                       |
| `MAIL_BUCKET`                                | R2                      | The bucket the mail service writes raw mail and attachments to (`wrangler r2 bucket create <name>`). The Worker reads attachments from it and stores profile pictures and workspace logos under `pictures/`.                                                                                                                                                                                                                                                                            |
| `STORAGE_BUCKET`                             | R2                      | The bucket Storage keeps people's files in: `wrangler r2 bucket create omni-storage`, or your own name in `wrangler.jsonc`. Separate from `MAIL_BUCKET` because these files cannot be rebuilt from the mail host: back it up, and never give it a lifecycle rule that expires objects. One bucket per database: never point two installs (staging and production, say) at the same bucket, because the daily sweep deletes the files of every workspace its own database does not know. |
| `DESKTOP_BUCKET`                             | R2                      | Desktop app releases: the updater manifest and installers, served at `/desktop/latest.json` (macOS), `/desktop/windows/latest.json`, `/desktop/download/macos`, `/desktop/download/windows` and `/desktop/releases/*` (`wrangler r2 bucket create omni-desktop`). Filled by `apps/desktop/scripts/release-macos.sh` and `release-windows.sh`; empty, those routes answer 404 and installed apps simply never update.                                                                    |
| `IMAGES`                                     | Images                  | Storage thumbnails: resizes image files to small WebPs, kept in `STORAGE_BUCKET` beside the file. Nothing to create: the `images` binding is part of every Cloudflare account, and each file and size is drawn once and billed as one unique transformation under Cloudflare Images pricing, which has a free monthly allowance. `wrangler dev` resizes locally.                                                                                                                        |
| `AI_QUEUE`                                   | Queue                   | `wrangler queues create omni-ai` and `wrangler queues create omni-ai-dlq`; the Worker produces and consumes both. Failed jobs land in the DLQ after `max_retries`, and the Worker's DLQ consumer records them in `dead_letters` (see [Observability](#observability)). A DLQ is the source queue's name plus `-dlq`.                                                                                                                                                                    |
| `REPLAY_GUARD`                               | Durable Object (SQLite) | Created by the `migrations` block on first deploy. Remembers nonces of signed mail-service calls.                                                                                                                                                                                                                                                                                                                                                                                       |
| `REALTIME`                                   | Durable Object (SQLite) | Same migration. One per org; holds each open app's hibernatable websocket (`GET /api/realtime`).                                                                                                                                                                                                                                                                                                                                                                                        |
| `DOMAIN_ADD_LIMITER`, `DOMAIN_CHECK_LIMITER` | Rate limiting           | Nothing to create. Per-workspace limits on adding and checking domains (`ratelimits` in `wrangler.jsonc`); `namespace_id` must be unique in your account.                                                                                                                                                                                                                                                                                                                               |
| `DOMAIN_WATCH`                               | Durable Object (SQLite) | Migration `v2`. One per domain claim; re-checks DNS while the DNS page is open.                                                                                                                                                                                                                                                                                                                                                                                                         |
| `RATE_LIMITER`                               | Durable Object (SQLite) | Migration `v3`. One per rate-limit key (hashed); counts hits in a window, then clears itself. See [Rate limits](#rate-limits).                                                                                                                                                                                                                                                                                                                                                          |

Connection budget: Hyperdrive's origin limit plus the mail service's pool (5) must stay below
your Postgres `max_connections` minus its reserved slots, with a few left for migrations. Over
it, every query fails with `remaining connection slots are reserved`. Hyperdrive defaults to 60,
more than small plans allow: with `max_connections` 25 (3 reserved), use 12. Check with
`SHOW max_connections;` and change it with `wrangler hyperdrive update <id>
--origin-connection-limit=<n>`.

Variables (`vars` in `wrangler.jsonc`, or the dashboard; `keep_vars` keeps dashboard values on
deploy) and secrets (`wrangler secret put <NAME>`). Locally, copy `apps/worker/.dev.vars.example`
to `.dev.vars`.

| Variable                       | Kind   | Required | Notes                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------ | ------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`           | secret | yes      | At least 32 random characters.                                                                                                                                                                                                                                                                                                                                                  |
| `BETTER_AUTH_URL`              | var    | yes      | Public origin of the Worker (and the web app it serves). Magic links point here.                                                                                                                                                                                                                                                                                                |
| `AUTH_TRUSTED_ORIGINS`         | var    | no       | Comma-separated web/app origins. Include `omni://` to let the iOS and desktop apps sign in (their magic links end on that scheme).                                                                                                                                                                                                                                              |
| `AUTH_ALIAS_ORIGINS`           | var    | no       | Comma-separated extra public origins, each a custom domain on this Worker. A request on one uses it in place of `BETTER_AUTH_URL` (and of `WEB_APP_URL` when that is the same origin) for links, OAuth callbacks and passkeys, whose RP ID becomes its host; it is also a trusted origin. Add `<alias>/api/auth/callback/google` to the Google client for Google sign-in there. |
| `AUTH_PASSKEY_RP_ID`           | var    | no       | WebAuthn relying party ID.                                                                                                                                                                                                                                                                                                                                                      |
| `APP_NAME`                     | var    | no       | Defaults to `Wok`.                                                                                                                                                                                                                                                                                                                                                              |
| `WEB_APP_URL`                  | var    | no       | Web app origin; invitation emails link to `<WEB_APP_URL>/invite/<id>`. Defaults to `BETTER_AUTH_URL`.                                                                                                                                                                                                                                                                           |
| `GOOGLE_CLIENT_ID`             | var    | no       | Google OAuth client ID. With `GOOGLE_CLIENT_SECRET`, the login page shows "Using Google". See [Sign in with Google](#sign-in-with-google).                                                                                                                                                                                                                                      |
| `GOOGLE_CLIENT_SECRET`         | secret | no       | Google OAuth client secret. Set both or neither; one alone stops the Worker from starting.                                                                                                                                                                                                                                                                                      |
| `GOOGLE_CALENDAR`              | var    | no       | `on` (default) shows a Gmail account's primary Google Calendar, `all` every calendar in its list, `off` none; see [Connecting a Gmail account](#connecting-a-gmail-account).                                                                                                                                                                                                    |
| `MAIL_SERVICE_URL`             | var    | yes      | Base URL of the mail service; the Worker pings `POST /ping` on it.                                                                                                                                                                                                                                                                                                              |
| `MAIL_SERVICE_HMAC_SECRET`     | secret | yes      | Same value as the mail service's.                                                                                                                                                                                                                                                                                                                                               |
| `SYSTEM_MAIL_FROM`             | var    | no       | Address magic links, invitations and notices come from (Email Sending). Empty disables them; people added to a Storage item are then added without a mail and find it under Shared with me.                                                                                                                                                                                     |
| `SENTRY_DSN`                   | var    | no       | Empty keeps Sentry off. Its environment tag is `ENVIRONMENT`.                                                                                                                                                                                                                                                                                                                   |
| `MCP_FEEDBACK_WEBHOOK_URL`     | secret | no       | A chat incoming webhook (Slack's, or any taking `{"text": …}`) that gets each report agents send with the MCP `report_feedback` tool. Reports are stored in `agent_feedback` either way.                                                                                                                                                                                        |
| `GEMINI_API_KEY`               | secret | no       | Triage on Google's Gemini Decision 2: Needs reply, Awaiting reply and each member's own labels.                                                                                                                                                                                                                                                                                 |
| `GEMINI_MODEL`                 | var    | no       | Gemini decision model override. Defaults to `gemini-decision-2`.                                                                                                                                                                                                                                                                                                                |
| `GEMINI_API_URL`               | var    | no       | Gemini API base URL. Defaults to `https://generativelanguage.googleapis.com`.                                                                                                                                                                                                                                                                                                   |
| `ANTHROPIC_API_KEY`            | secret | no       | Triage when neither Gemini nor Jev has a key (it never adds members' own labels), and Drive's reading of pictures and scanned PDFs. Without any AI key threads stay unsorted (a wordless reply of yours still files as FYI).                                                                                                                                                    |
| `ANTHROPIC_BASE_URL`           | var    | no       | Model API base URL, for a proxy or gateway.                                                                                                                                                                                                                                                                                                                                     |
| `DRIVE_OCR`                    | var    | no       | `off` stops Drive transcribing pictures and scanned PDFs with the model. On by default when `ANTHROPIC_API_KEY` is set: up to 8 files a minute.                                                                                                                                                                                                                                 |
| `TRANSCRIBE_PROVIDER`          | var    | no       | Meetings' transcription engine: `assemblyai`, `openai` (any OpenAI-compatible server), `workers-ai` or `none` (default; Meetings is off). `workers-ai` needs an `"ai": { "binding": "AI" }` entry in `wrangler.jsonc`; without it Meetings stays off.                                                                                                                           |
| `TRANSCRIBE_URL`               | var    | no       | The engine's base URL: AssemblyAI's EU host, or your OpenAI-compatible server.                                                                                                                                                                                                                                                                                                  |
| `TRANSCRIBE_MODEL`             | var    | no       | The engine's model, e.g. `whisper-1`.                                                                                                                                                                                                                                                                                                                                           |
| `TRANSCRIBE_API_KEY`           | secret | no       | The engine's key, for `assemblyai` and for a server that asks for one.                                                                                                                                                                                                                                                                                                          |
| `MEETINGS_FIRST_RETRY_SECONDS` | var    | no       | Seconds a failed Meetings step waits before its first retry; each later retry waits twice as long, up to 10 minutes. Default `30`.                                                                                                                                                                                                                                              |
| `TYPESAFE_API_KEY`             | secret | no       | Triage on TypeSafe's Jev when `GEMINI_API_KEY` is empty, and mail and Drive search reordered by Jev's relevance judgment (Drive search also finds files by meaning). Without it search keeps full-text order.                                                                                                                                                                   |
| `TRIAGE_PROVIDER`              | var    | no       | `gemini`, `jev` or `claude`; defaults to the first of them whose key is set.                                                                                                                                                                                                                                                                                                    |
| `JEV_MODEL`                    | var    | no       | Jev model override.                                                                                                                                                                                                                                                                                                                                                             |
| `TYPESAFE_API_URL`             | var    | no       | TypeSafe API base URL. Defaults to `https://api.typesafe.ai`.                                                                                                                                                                                                                                                                                                                   |
| `EXPO_PUSH_ENABLED`            | var    | no       | `true` sends Expo push to members with no app open. Default `false`.                                                                                                                                                                                                                                                                                                            |
| `IOS_APP_IDS`                  | var    | no       | `<team id>.<bundle id>` of iOS builds that open share links (`/s/<id>`) as universal links, comma-separated; build with `OMNI_IOS_LINK_HOST` set to this host.                                                                                                                                                                                                                  |
| `EXPO_ACCESS_TOKEN`            | secret | no       | Only if your Expo project enforces push security.                                                                                                                                                                                                                                                                                                                               |
| `DOMAIN_CONNECT_PROVIDER_ID`   | var    | no       | Domain Connect provider id our templates are published under. Empty hides one-click setup.                                                                                                                                                                                                                                                                                      |
| `DOMAIN_CONNECT_KEY_HOST`      | var    | no       | TXT host of the public key, for templates that require signed requests.                                                                                                                                                                                                                                                                                                         |
| `DOMAIN_CONNECT_PRIVATE_KEY`   | secret | no       | PKCS#8 PEM key that signs Domain Connect apply URLs.                                                                                                                                                                                                                                                                                                                            |
| `IMAGE_PROXY_DOH_URL`          | var    | no       | DNS-over-HTTPS (JSON) resolver the image proxy uses to refuse hosts that point at private addresses. Default Cloudflare's.                                                                                                                                                                                                                                                      |
| `SENDER_LOGO_ICON_SERVICE`     | var    | no       | Icon service for a sender's company logo when the site links no large icon; `{domain}` is replaced. Default Google's favicon service; `off` skips it.                                                                                                                                                                                                                           |
| `SENDER_LOGO_GRAVATAR`         | var    | no       | Picture for webmail senders; `{hash}` is the address's SHA-256. Default Gravatar; `off` leaves their initials.                                                                                                                                                                                                                                                                  |
| `STORAGE_MAX_FILE_BYTES`       | var    | no       | Largest file Storage accepts, in bytes. Default 100 GB (`107374182400`); 16 MB parts cap it near 156 GB.                                                                                                                                                                                                                                                                        |
| `STORAGE_HASH_CHECK_MAX_BYTES` | var    | no       | Largest upload whose declared `sha256` the Worker checks by reading the file once more (about 1.5 s of CPU a GB); a mismatch answers `422 CHECKSUM_MISMATCH`. Past it the hash is kept as sent. Default 8 GB.                                                                                                                                                                   |
| `STORAGE_MAX_OPEN_UPLOADS`     | var    | no       | Uploads one person may have in progress at once in a workspace; past it `POST /uploads` answers `429 TOO_MANY_UPLOADS`. Default 500.                                                                                                                                                                                                                                            |
| `STORAGE_MAX_RESERVED_BYTES`   | var    | no       | Bytes one person's uploads in progress may hold in a workspace (they count against its storage until they finish). Default 1 TB (`1099511627776`).                                                                                                                                                                                                                              |
| `STORAGE_PERSONAL_GB`          | var    | no       | Without billing, most a Personal space may store, in GB (1024³ bytes; decimals allowed). Past it uploads answer `402 STORAGE_FULL`. Empty: no cap.                                                                                                                                                                                                                              |
| `STORAGE_MAX_GB`               | var    | no       | Ceiling on what any one workspace may store, in GB, whatever its plan. Empty: none.                                                                                                                                                                                                                                                                                             |
| `UPLOAD_MAX_BYTES`             | var    | no       | Largest file one upload may stage for a send, in bytes. Empty: 25 MB (`26214400`).                                                                                                                                                                                                                                                                                              |
| `ENVIRONMENT`                  | var    | no       | `production` (default). `development` (local only) also logs magic-link and invitation URLs. `test` (e2e suites) is the only value that allows `IMAGE_PROXY_TEST_ALLOW_ORIGIN`.                                                                                                                                                                                                 |

| `S2_BASIN_URL`, `S2_BASIN`, `S2_ACCESS_TOKEN` | both | no | Live co-editing of Markdown files. See [Live co-editing](#live-co-editing-optional). |
| `RATE_LIMIT_*` | var | no | Rate limits, `<count>/<seconds>` or `off`. See [Rate limits](#rate-limits). |
| `STRIPE_*`, `BILLING_*` | both | no | Optional billing. Leave unset to self-host with no plan and no limits. See [Billing](#billing-optional). |

The `triggers.crons` entry in `wrangler.jsonc` runs the domain re-check every six hours,
and once a day the billing reconcile and a sweep that deletes accounts which never
joined or created a workspace and have not signed in for 30 days (an invitation sent later lets
them sign up again). For Storage the daily run also deletes what has been in Trash for
30 days, recounts each workspace's usage, and removes deleted workspaces' files from
`STORAGE_BUCKET`; the every-minute run aborts uploads that received no part for 24
hours, or that opened six days ago (R2 drops an unfinished multipart upload after seven). It needs no setup beyond the deploy.

Magic links, invitations and domain notices are sent with Cloudflare Email Sending (the Worker's
`EMAIL` binding) from `SYSTEM_MAIL_FROM`, under `APP_NAME`. No mailbox is needed. Onboard
the address's domain once: Cloudflare dashboard, **Compute** > **Email Service** > **Email
Sending** > **Onboard Domain**, which adds its records under `cf-bounce.<domain>`. Sending to any
address needs the Workers Paid plan. `wrangler dev` sends nothing: it keeps each message, and the
e2e suites read them from wrangler's local explorer API. Locally, `ENVIRONMENT=development` (the `.dev.vars.example` default)
also prints each link to the `wrangler dev` console as `{"event":"auth.dev_link",...}`, so you
can sign in without opening GreenMail. Those URLs sign you in: never set `development` in
production.

#### Sign in with Google

Optional. In the Google Cloud console, create an OAuth client of type "Web application" with
the authorized redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google` (locally, with Vite,
`http://localhost:5173/api/auth/callback/google`). Set `GOOGLE_CLIENT_ID` as a var and
`GOOGLE_CLIENT_SECRET` as a secret. The login page asks `GET /api/sign-in-methods` and shows the
button only when both are set. A Google account signs up only when Google says its email is
verified. With `SIGN_UP=invitation`, one whose email has no account and no pending invitation is
sent back to `/login?error=SIGN_UP_REQUIRES_INVITATION`.
A Google account whose email matches an existing user signs in as that user only once that
user's email is verified (any magic-link sign-in verifies it); until then the callback returns
`?error=account_not_linked`.

#### Connect Gmail

The same OAuth client lets a member connect their own Gmail account as a personal inbox. Add a
second authorized redirect URI, `<BETTER_AUTH_URL>/api/connect/google/callback`. The consent screen asks for `https://mail.google.com/` (IMAP and SMTP
with XOAUTH2), which Google treats as a restricted scope, so a public install needs Google's
verification. The web app sends the member to `GET /api/connect/google/start`; the Worker
redirects to Google with PKCE, and on the callback hands the one-time code, signed, to the mail
service, which exchanges it and keeps the refresh token. The Worker never holds a Google token.
The browser lands on `<WEB_APP_URL>/settings/accounts?google=connected&mailboxId=…`, or
`?google=error&reason=expired|denied|failed|in_use`. `GET /api/connect/google` says whether
Google is configured and lists the connected accounts; `DELETE /api/connect/google/:mailboxId`
disconnects one.

#### Live co-editing (optional)

With an S2 basin, everyone editing a Markdown file in Drive types into the same page.
Without one, each editor saves on its own and a save that someone
else's beat is refused, never overwritten. The browser never reaches S2: the Worker reads and
appends for it.

- **Self-hosted:** run `s2-lite` (`ghcr.io/s2-streamstore/s2`, `s2 lite`; `compose.yml` has the
  local one) and give it a basin that creates streams on first append and read
  (`create_stream_on_append`, `create_stream_on_read`). Set `S2_BASIN_URL` to its `/v1` URL and
  `S2_BASIN` to the basin's name. It must be reachable from your Worker.
- **S2 (s2.dev):** create the basin with the same two settings, set `S2_BASIN_URL` to
  `https://<basin>.b.aws.s2.dev/v1` and `S2_BASIN`, and store an access token scoped to that
  basin as the `S2_ACCESS_TOKEN` secret.

A file's stream holds its live edits until the basin's retention drops them; editors write a
checkpoint (a `snap`) every 200 records and read from the latest one, so retention trims only
records nothing needs. The Markdown file stays the truth, and a stream lost early costs at most
the edits since the last save.

#### Rate limits

The Worker limits the routes that send mail, call the mail service, fetch remote URLs (the
image proxy), answer without a sign-in (Storage's links) or let someone guess at sign-in, in the `RATE_LIMITER` Durable Object (one
instance per key, so counts are exact). Each is a var of the form `<count>/<seconds>`; `off` disables it, empty means the default. Over a
limit the Worker answers `429` with `Retry-After`. Per-IP limits key on `CF-Connecting-IP`,
which Cloudflare sets and clients cannot.

| Variable                           | Default    | Counts                                                                                                                                                                        |
| ---------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RATE_LIMIT_AUTH`                  | `60/60`    | Per IP: every sign-in step (magic link and its link, passkey options and verify, Google). Session reads are free.                                                             |
| `RATE_LIMIT_MAGIC_LINK`            | `5/900`    | Per email address: magic-link requests, so nobody can flood an inbox from your no-reply mailbox.                                                                              |
| `RATE_LIMIT_INVITE`                | `30/3600`  | Per inviting user: invitations sent or resent.                                                                                                                                |
| `RATE_LIMIT_SEARCH`                | `60/60`    | Per member: searches.                                                                                                                                                         |
| `RATE_LIMIT_SEND`                  | `100/3600` | Per member: new mail and replies.                                                                                                                                             |
| `RATE_LIMIT_ACTIONS`               | `300/60`   | Per member: other writes that reach IMAP (read state, archive, move).                                                                                                         |
| `RATE_LIMIT_PROVISION`             | `30/3600`  | Per member: creating a mailbox, which calls the mail service. Adding and checking domains have their own per-workspace limits (`DOMAIN_ADD_LIMITER`, `DOMAIN_CHECK_LIMITER`). |
| `RATE_LIMIT_IMAGE_PROXY`           | `300/60`   | Per member: image-proxy fetches of images not already cached (cached ones are free).                                                                                          |
| `RATE_LIMIT_STORAGE_SHARE`         | `60/3600`  | Per member: people added to a file or folder in Storage, each of whom is sent one mail. Changing a role sends none and is free.                                               |
| `RATE_LIMIT_STORAGE_SHARE_NEW`     | `10/86400` | Per person, on top of the above, while their account is under 7 days old or the workspace has no plan in good standing.                                                       |
| `RATE_LIMIT_STORAGE_LINK`          | `300/60`   | Per signed-in person, or per IP for a visitor who is not: requests to Storage's link door (`/api/storage/shared/*`).                                                          |
| `RATE_LIMIT_STORAGE_LINK_PASSWORD` | `10/900`   | Per link and visitor: tries at a link password (`POST /api/storage/shared/:shareId/unlock`).                                                                                  |
| `RATE_LIMIT_STORAGE_LINK_LIVE`     | `30/60`    | Per signed-in person, or per IP: live-document sockets opened through a link (`GET /api/storage/shared/:shareId/realtime`).                                                   |
| `RATE_LIMIT_STORAGE_LINK_COMMENT`  | `30/600`   | Per guest: comments written through a link with no sign-in.                                                                                                                   |
| `RATE_LIMIT_STORAGE_SYNC`          | `600/60`   | Per person and desktop app: requests to the desktop sync API (`/api/storage/sync/*`).                                                                                         |
| `RATE_LIMIT_BOOKING`               | `120/60`   | Per IP: reads of a public booking page (`GET /api/booking/:slug`).                                                                                                            |
| `RATE_LIMIT_BOOKING_NEW`           | `10/3600`  | Per IP: meetings booked through a booking link, each of which sends the visitor an invitation from the owner's inbox.                                                         |
| `RATE_LIMIT_FEEDBACK`              | `20/3600`  | Per person: reports agents send with the MCP `report_feedback` tool.                                                                                                          |

#### Billing (optional)

Off unless `STRIPE_SECRET_KEY` is set. With it off there is no plan, no limit and no read-only
state: every workspace works as it always has. Hosted Wok turns it on; most self-hosters never
need to.

When on, a workspace gets one free trial (a week by default, no card, once per workspace and once
per account) and then a flat paid plan, one price per workspace whatever its size: **Team** or
**Business**. Each plan holds a number of members (open invitations count), inboxes, domains and
GB of Drive, and allows a monthly amount of AI triage, drafted replies and meeting minutes. The
numbers are `PLAN_LIMITS` in `packages/contracts/src/plans.ts`. Every limit is a hard cap: past
one, that one thing is refused (`402 PLAN_LIMIT`, or for a monthly allowance, triage pauses until
the next period). A workspace with no plan in good standing is read-only: its mail syncs and
reads, but nothing is sent or changed, and setup still works.

| Variable                        | Kind   | Required with billing | Notes                                                                                                          |
| ------------------------------- | ------ | --------------------- | -------------------------------------------------------------------------------------------------------------- |
| `BILLING`                       | var    | no                    | `off` turns billing off with the Stripe settings left in place (and unchecked). Empty: on when the key is set. |
| `STRIPE_SECRET_KEY`             | secret | turns it on           | Stripe secret key (`sk_test_…` in development; a restricted `rk_…` key works).                                 |
| `STRIPE_WEBHOOK_SECRET`         | secret | yes                   | Signing secret of the webhook endpoint below (`whsec_…`).                                                      |
| `STRIPE_PRICE_MONTHLY`          | var    | yes                   | Price id of **Team**'s monthly price. Amounts live in Stripe.                                                  |
| `STRIPE_PRICE_YEARLY`           | var    | no                    | Price id of Team's yearly price. Empty offers Team monthly only.                                               |
| `STRIPE_PRICE_BUSINESS_MONTHLY` | var    | no                    | Price id of **Business**'s monthly price. Empty: Business is not offered.                                      |
| `STRIPE_PRICE_BUSINESS_YEARLY`  | var    | no                    | Price id of Business's yearly price.                                                                           |
| `STRIPE_PUBLISHABLE_KEY`        | var    | no                    | Publishable key (`pk_test_…`, same mode as the secret key). Owners add cards in the app; empty: in the portal. |
| `BILLING_TRIAL_DAYS`            | var    | no                    | Free trial length in days, once per workspace and once per account, no card needed. Empty: 7. `0`: no trial.   |
| `STRIPE_PRICE_STORAGE`          | var    | no (both or none)     | Price id of the metered monthly price extra GB past a paid plan's are billed at.                               |
| `STRIPE_STORAGE_METER_EVENT`    | var    | no (both or none)     | Event name of the Stripe meter behind that price.                                                              |

Set any of them without `STRIPE_SECRET_KEY` (or the key without the required ones) and the Worker
refuses to start, naming the variable.

Setup in Stripe:

1. Create one product per paid plan, **Team** and **Business** (customers see each product's name
   on Checkout and invoices), each with a recurring monthly price and optionally a yearly one; put
   their ids in the price variables. Each price is a plan's own: never share one between plans.
2. Add a webhook endpoint at `<BETTER_AUTH_URL>/api/auth/stripe/webhook` for
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`
   and `customer.subscription.deleted`; its signing secret is `STRIPE_WEBHOOK_SECRET`. Set the
   endpoint's API version to `2025-03-31` or later (the Stripe SDK Wok uses pins
   `2026-08-26.dahlia`): the billing period is read from each subscription item's
   `current_period_start` / `current_period_end`, which older versions do not send, and the
   plan's period dates would be stored as invalid dates.
3. Turn on the customer portal (Settings → Billing → Customer portal) so owners can cancel and
   update cards. Moving between Team and Business, and between monthly and yearly, is
   `POST /api/billing/plan` in the app (a move up is charged at once and applies only once paid; a
   move down is credited on the next invoice); if you also let the portal switch plans, list both
   products there. Saved cards and invoices are also in the app's Billing page, which reads
   them from Stripe; adding a card there needs `STRIPE_PUBLISHABLE_KEY` (Developers → API keys).

##### Storage on the plan

Each plan includes its GB of Drive. With the two storage variables unset, that is a hard cap
(`402 STORAGE_FULL`). With them set, a paying monthly workspace with a card may pass it, and is
billed per whole extra GB for the most it stored in the billing period; a trial, a yearly plan and
a workspace with no card stay capped. Set `STORAGE_MAX_GB` too, so a runaway script cannot run up a
bill.

In Stripe:

1. Create a meter (Billing → Meters): event name of your choice (it is
   `STRIPE_STORAGE_METER_EVENT`), aggregation **Last**, customer mapping `stripe_customer_id`,
   value key `value`. `Sum` would add up every day's report; it must be `Last`.
2. Create a product (say "Extra storage") with a recurring **monthly**, **usage-based** price on
   that meter, per unit (one unit is one GB). Its id is `STRIPE_PRICE_STORAGE`. It must be
   monthly: it is added to monthly subscriptions, and a subscription's prices share one interval.
3. Nothing else: Wok adds the price to a workspace's subscription the first time it stores more
   than the allowance, and reports once a day (the `47 3 * * *` cron). While a subscription has
   that item, Stripe's customer portal lets its owner cancel but not change the plan; Wok takes
   the item off again a week into a billing period that stays under the allowance.

Locally, no webhook endpoint is registered in Stripe: the Stripe CLI forwards your sandbox's
events to the Worker. Its signing secret is `STRIPE_WEBHOOK_SECRET`. It has stayed the same
across runs for the same account and machine; if signatures start failing, print it again:

```bash
stripe listen --print-secret
```

Then keep this running next to `wrangler dev`:

```bash
stripe listen --forward-to localhost:8787/api/auth/stripe/webhook --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted
```

`stripe events resend <evt_id>` replays a real event; the Worker answers `applied: false` and
changes nothing.

#### Security headers

Every response carries HSTS (two years, subdomains included), `X-Content-Type-Options: nosniff`
and a Permissions-Policy that turns off unused browser features (passkeys stay on). The web
app's files get them from `apps/web/public/_headers`, which Cloudflare applies to static assets,
with a CSP that loads scripts, frames and connections only from your own origin. Worker answers
get them from `apps/worker/src/security-headers.ts`, with a deny-all CSP unless the route sets
its own (message HTML is sandboxed with scripts off). Serve Wok over HTTPS only: HSTS makes
browsers refuse plain http on that host for two years.

The mail service reports new and changed mail with a signed `POST /internal/mail-events`
(timestamp and nonce required; replays are rejected). Expose `/internal/*` only to it.

Sanitized mail HTML loads remote images through `GET /api/image-proxy?url=...` and inline
images and attachments through `GET /api/attachments/<sha256>`; the mail service writes those
paths (`IMAGE_PROXY_URL`, `ATTACHMENT_URL`). The proxy needs a signed-in member, fetches only
http(s) on standard ports, refuses private, loopback, link-local and metadata addresses on every
redirect hop (up to 3), and returns only raster images up to 5 MB within 8 s, cached for a day.

```bash
pnpm --filter @omni/worker dev      # wrangler dev on :8787 (we wrap it in Doppler)
pnpm --filter @omni/worker exec wrangler deploy
```

To deploy from git with Cloudflare Workers Builds instead, use build command
`pnpm --filter @omni/web build`, deploy command `pnpm --filter @omni/worker deploy:cloudflare`,
root `/`, and build variables `HYPERDRIVE_ID`, `WORKER_DOMAIN` (optional, comma-separated),
`WORKER_PLACEMENT` (optional) and `WORKER_VAR_<NAME>` for each var you change from `wrangler.jsonc`
(`apps/worker/scripts/deploy-cloudflare.mjs`). `WORKER_PLACEMENT` runs the Worker beside your
database: its cloud region (`aws:us-east-1`, `gcp:us-east4`, `azure:eastus`) or `smart`. Every API
request makes several database round trips, so a Worker at the user's edge pays the distance to the
database on each one (a few hundred ms per request one region over); unset keeps Cloudflare's
default, the data center nearest the request. For readable Worker stack traces in Sentry, also
set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_WORKER_PROJECT`: the script then uploads the
bundle's source maps under the deployed version id, which the Worker reports as its release
(a failed upload never fails the deploy). The web build in the same Workers Build reads
`VITE_SENTRY_DSN`, and with `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` uploads its own. Set secrets with `wrangler secret`; deploys keep
them.

To work on the web app with hot reload, run the Worker with `BETTER_AUTH_URL` set to Vite's
origin (so magic links land on Vite), then Vite, which forwards `/api` to the Worker:

```bash
pnpm --filter @omni/worker dev --var BETTER_AUTH_URL:http://localhost:5173
pnpm --filter @omni/web dev         # http://localhost:5173
```

## Web app build (`apps/web`)

Built by Wrangler with the Worker; it needs no config. Optional build-time variables, documented
in `apps/web/.env.example` and validated by `vite.config.ts`:

| Variable                  | Required | Notes                                                                                     |
| ------------------------- | -------- | ----------------------------------------------------------------------------------------- |
| `OMNI_API_ORIGIN`         | no       | Dev only: Worker that `pnpm dev` forwards `/api` to. Defaults to `http://localhost:8787`. |
| `VITE_SENTRY_DSN`         | no       | Sentry DSN for the browser. Unset keeps error reporting off. Ships in the bundle.         |
| `VITE_SENTRY_ENVIRONMENT` | no       | Sentry environment tag; defaults to `production`.                                         |
| `SENTRY_AUTH_TOKEN`       | no       | Secret. With `SENTRY_ORG` and `SENTRY_PROJECT`, the build uploads source maps to Sentry   |
| `SENTRY_ORG`              | no       | and deletes them from `dist/`. Without all three the maps stay in the build and are       |
| `SENTRY_PROJECT`          | no       | served next to the bundle.                                                                |

## Observability

All three units are observable without any extra service; Sentry is optional everywhere.

- **Logs** are JSON lines: `time`, `level`, `event`, and where they apply `component`,
  `requestId`, `orgId`, `durationMs` and ids. Never message content, addresses or credentials;
  request lines carry the route pattern (`/api/threads/:id/reply`), not the URL. The Worker's go
  to Workers Logs (`observability` in `wrangler.jsonc`); the mail service's go to stdout.
- **Request IDs.** Every request gets one: the caller's `x-request-id` when it is 8-128 URL-safe
  characters (the web app sends a UUID per call), else a fresh one, echoed on the response. The
  Worker passes it to the mail service as `x-omni-request-id`, covered by the HMAC signature (a
  forged or stripped ID fails verification), and stores it on `mail_actions.request_id` and on
  AI queue jobs. Search either unit's logs for it to follow one action across processes.
- **Sentry** (`SENTRY_DSN`, `VITE_SENTRY_DSN`): errors, plus sampled traces from the Worker and
  the web app, sized for Sentry's free plan (`packages/mail-core/src/telemetry.ts`): 2% of
  requests and page loads, 10% of Drive's (`/api/storage/*`, `/:workspace/files/*`, `/s/:id`),
  none for `/health`, the realtime socket or the every-minute cron, and a web trace continues
  into the Worker. Each tab or isolate sends at most 50 errors, and the web app drops errors
  nobody can act on (offline fetches, aborted requests, stale chunks after a deploy, browser
  extensions). No session replay or profiling. The SDKs collect no headers, cookies, bodies,
  query strings or user info, and every event, span and breadcrumb is scrubbed of mail content,
  addresses and credentials before it leaves. Events are tagged with the request ID and an
  `area` (`drive` or `other`). The web app's CSP (`apps/web/public/_headers`) allows Sentry's
  hosted ingest hosts; a self-hosted Sentry adds its own host there.
- **Dead letters**: AI jobs that used up their retries (`dead_letters`, written by the Worker's
  consumers) and outbox actions that failed for good (`mail_actions` with status `failed`), with
  their error and request ID, in one listing:

```bash
pnpm --filter @omni/mail dead-letters [--org <org id>] [--since 24h] [--limit 50] [--json]
# In the mail service's container image: node dist/dead-letters.js --since 24h
```

It needs `DATABASE_URL` and reads every org, so run it as an operator. It prints ids, errors and
request IDs, never payloads.
