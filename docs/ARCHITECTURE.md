# Architecture v2 (as built)

Final | State of `dev` on 2026-12-26 | The Milestone 1 plan, with the options that were compared, is kept unchanged in [ARCHITECTURE-v1.md](ARCHITECTURE-v1.md).

The decision from v1 holds: a modular monolith with the run table as an outbox and Redis Streams as the broker ([ADR 0003](adr/0003-workflow-engine-broker.md)). Here we describe what we built on that decision. Section 8 lists where it differs from the plan and why.

## 1. Overview

This diagram shows the containers a run passes through and what travels between them (`backup`, `mailpit` and `android-builder` are left out).

```mermaid
flowchart TD
    web["Web: React, served by nginx"]
    android["Android: React Native"]
    api["api"]
    scheduler["scheduler"]
    worker["worker"]
    pg[("PostgreSQL")]
    redis[("Redis")]
    ext["External services: GitHub, Google, Discord..."]

    web -->|"REST, session cookie"| api
    android -->|"REST, Bearer token"| api
    api -->|"accounts, workflows, manual runs"| pg
    api -->|"run IDs, sign-in state, attempt counters"| redis
    api -->|"OAuth codes, token refresh"| ext
    scheduler -->|"new runs and cursor"| pg
    scheduler -->|"run IDs"| redis
    scheduler -->|"Poll"| ext
    redis -->|"run IDs"| worker
    worker -->|"claim, steps, result"| pg
    worker -->|"Execute"| ext
```

One Go binary ([`server/cmd/area/main.go`](../server/cmd/area/main.go)) starts in one of three roles chosen by `ROLE`: `api`, `scheduler` or `worker`. `compose.yaml` runs one container per role plus `postgres`, `backup`, `redis`, `mailpit`, `web` and `android-builder`, which writes `dist/AREA.apk` and exits.

The api serves accounts and sessions, linked services, workflows, runs and `/about.json`. It publishes its OpenAPI 3 contract at `/openapi.yaml`, with a readable version at `/docs`. Redis saves to disk once per second (AOF, `everysec`), and the workers read the `runs` stream as one consumer group, `workers`.

## 2. Server modules

| Package | Owns |
|---|---|
| `auth` | Accounts, Argon2id passwords, email verification, JWT sessions, `RequireAuth` |
| `sso` | Google sign-in, on the web and on Android |
| `oauth` | Linking third-party accounts, token storage and refresh, `CredentialSource` |
| `seal` | Encrypting stored tokens with AES-256-GCM |
| `node` | The node interfaces, the registry, schemas and workflow validation |
| `connectors/*` | One package per service; `connectors.Register` is the only list of them |
| `api` | Workflow and run HTTP handlers, `/about.json`, OpenAPI, CORS |
| `engine` | Walking a workflow for one run and recording each step |
| `scheduler` | The single-leader polling loop |
| `worker` | Stream consumers, the claim, the recovery sweep |
| `queue` | `Enqueue` on the Redis stream |
| `db` | Migrations (run by the api at start) and sqlc queries |
| `mail` | SMTP sender: Mailpit by default, or a real provider with a login over STARTTLS |
| `ratelimit` | Attempt counters in Redis, for the login and registration limits |
| `health` | `GET /healthz` |
| `httpjson` | JSON answers and the `{"error": code}` form |

Modules only meet through these packages' exported functions. `internal/` keeps them private to the server; boundaries between modules are kept by code review. Nothing outside `engine` knows how a run is walked.

## 3. How a run happens

This diagram shows a run from the event the scheduler detects to the reaction, and why the commit comes before the `XADD`.

```mermaid
sequenceDiagram
    participant S as scheduler
    participant X as External service
    participant P as PostgreSQL
    participant R as Redis
    participant W as worker

    S->>P: enabled workflows and their poll_cursor
    S->>X: Poll(config, cursor, creds)
    X-->>S: new events
    S->>P: one transaction: INSERT runs (PENDING) + new cursor
    S->>R: after the commit: XADD runs, run_id
    Note over P,R: If the XADD is lost,<br/>the worker sweep publishes<br/>the PENDING run again
    W->>R: XREADGROUP
    R-->>W: run_id
    W->>P: claim: UPDATE to RUNNING if still PENDING
    W->>X: Execute the reaction
    W->>P: step SUCCEEDED, then run SUCCEEDED
    W->>R: XACK
```

### 3.1 Triggers poll, nothing listens for webhooks

The scheduler is the only process that calls `Poll` ([`scheduler.go`](../server/internal/scheduler/scheduler.go)):

1. It holds `pg_try_advisory_lock` on a dedicated connection. A second scheduler waits and retries every `SCHEDULER_LOCK_RETRY` (500 ms) until it gets the lock, so scaling the role never polls twice.
2. Every `SCHEDULER_POLL_EVERY` (30 s) it lists the enabled workflows and their `poll_cursor`.
3. For each one it gets the owner's credentials (3.3), then calls `Poll(ctx, config, cursor, creds)` under a 30 s timeout. The first poll, with an empty cursor, only returns the cursor, so old events never start runs.
4. In one transaction it inserts a `runs` row per event with `ON CONFLICT (workflow_id, external_event_id) DO NOTHING` and stores the new cursor. A crash in between can only make the next poll read the same events, and the unique key drops them.
5. After the commit it publishes each new run ID to the stream.

`TriggerNode` still declares `HandleWebhook`, but every trigger embeds `node.NoWebhook` and no route receives webhooks (section 8).

`POST /workflows/{id}/trigger` is the manual path: same insert with a random `external_event_id`, same publish after commit, answers `202` with the run ID.

### 3.2 The runs table is the outbox

The run is committed as `PENDING` before it is published, so PostgreSQL is the source of truth. Redis carries the run IDs, plus short-lived data that has nothing to do with runs: the temporary state of an OAuth link or a Google sign-in (10 minutes) and the attempt counters of the login and registration limits. Losing any of it loses no run: the runs are in PostgreSQL, a link or sign-in in progress is started again, and the counters restart from zero. These mechanisms close the gaps between the two ([`worker.go`](../server/internal/worker/worker.go)):

| Gap | What closes it |
|---|---|
| The process dies after the commit, before `XADD` | The sweep (every 30 s) publishes again every `PENDING` run older than 30 s, 100 per pass |
| A worker dies after reading a message, before the claim | The reclaim (same tick) takes messages idle for more than 30 s with `XAUTOCLAIM`, and the run is executed |
| A worker dies after the claim, in the middle of the run | The run stays `RUNNING`. Once 5 min 30 s have passed since the claim (`RUN_TIMEOUT` plus 30 s), the same tick marks it `FAILED`, and its owner replays it by hand. It is not run again on its own, because we cannot know whether the reaction was already sent |
| Redis loses its data while the workers run | `XREADGROUP` answers `NOGROUP`, the worker creates the group again from `0`, and the sweep publishes the `PENDING` runs |
| The sweep and the stream deliver the same run twice | The claim `UPDATE runs SET status='RUNNING' ... WHERE id=$1 AND status='PENDING'`; 0 rows means a duplicate, which is acknowledged and dropped |

A message that cannot be parsed is acknowledged and logged, so it cannot block the group. A claim that fails on the database is not acknowledged, so reclaim delivers it again.

Once claimed, the run finishes even if the worker is stopping (`context.WithoutCancel`), then it is marked `SUCCEEDED`, `FAILED` or `DEAD` (retries exhausted), or put back to `PENDING` until its next retry, and acknowledged. `WORKER_CONCURRENCY` (4) consumers run per container.

This diagram shows every status a run can have in `runs.status` and what moves it from one to the next.

```mermaid
stateDiagram-v2
    [*] --> PENDING: new event or manual trigger
    PENDING --> RUNNING: claim
    RUNNING --> SUCCEEDED: no errors
    RUNNING --> PENDING: retry,<br/>at retry_at
    RUNNING --> DEAD: retries<br/>exhausted
    RUNNING --> FAILED: permanent error<br/>or dead worker
    DEAD --> PENDING: replay
    FAILED --> PENDING: replay
    SUCCEEDED --> [*]
```

### 3.3 Credentials

`registry.CredentialsFor` ([`registry.go`](../server/internal/node/registry.go)) is the single place a node gets a token:

- A node of a service without `OAuth2` (Discord, timer, email, dummy) gets empty credentials. Discord authenticates with the webhook URL in its config.
- A node of an OAuth2 service (GitHub, Google, Spotify, Notion) gets the workflow owner's access token from `oauth.Service`. It refreshes the token first when it expires within a minute. That read takes the row with `FOR UPDATE`, and the api refresher takes rows with `FOR UPDATE SKIP LOCKED`, so the two never spend the same refresh token: a caller waits for a refresh in progress and then reads the new token, and the refresher skips a row a caller holds.
- The api also runs a refresher that renews, every minute, tokens expiring in the next 10 minutes.
- If the service is not linked, or the refresh token is no longer accepted (`ErrRelinkRequired`), the scheduler skips that workflow and logs it once, not on every poll. In the engine the reaction step fails with that error.
- Tokens are stored encrypted with AES-256-GCM ([SEC-CRYPTO](security/SEC-CRYPTO.md)). A stored token that fails to decrypt (`ErrTokenUnreadable`: altered, copied from another row, or sealed with an unknown key) is never sent: the step fails at once, without retries, and the scheduler skips the workflow as above.

Linking uses the authorization code flow with PKCE. The state lives in Redis for 10 minutes, keyed by its hash, and is bound to the user and to the browser that started it (`area_oauth_binding` cookie). Providers are enabled by setting `<NAME>_CLIENT_ID` and `<NAME>_CLIENT_SECRET`: GitHub (`repo`, `read:user`), Google (`openid`, `email`, `gmail.readonly`, `gmail.send`, `drive.file`, offline access), Spotify (`user-library-read`, `playlist-modify-public`, `playlist-modify-private`) and Notion (no scopes: the user picks the pages AREA may see on Notion's consent screen; the client credentials go in a Basic header and the token never expires, so there is no refresh token). Accounts linked before Gmail and Drive were added must link Google again; until then the Google nodes fail with a message saying so.

### 3.4 The engine

`engine.Execute` ([`engine.go`](../server/internal/engine/engine.go)) loads the workflow, puts the trigger payload under `trigger`, and walks the tree from the trigger:

- A reaction gets its config with every `{{ node.key }}` resolved ([`resolve.go`](../server/internal/engine/resolve.go)). A value that is exactly one reference keeps its type. A missing optional key becomes `""`, and a missing required key fails the step.
- A condition compares two values (operators below) and follows one branch. A branch may hold another condition.
- Each step is written to `run_steps` with its status, output and error, keyed `UNIQUE (run_id, node_id)`.
- When a step fails, the walk stops. Every node not reached, the branch not taken or what came after the failure, is recorded as `SKIPPED`, and the run becomes `FAILED`.

A reaction that fails with a transient error (timeout, network error, 429, 5xx) is retried with exponential backoff and equal jitter (half of each wait is fixed and half is random, so each wait is at least as long as the one before), up to `RETRY_MAX_ATTEMPTS` (5) attempts. The step waits as `PENDING` with `next_retry_at`, the run goes back to `PENDING` with `runs.retry_at`, and the worker enqueues it again when due. A retry does not execute reactions that already succeeded. A run whose retries run out ends `DEAD` (the dead-letter store, `GET /runs/dead`), and `POST /runs/{runId}/replay` resumes a `DEAD` or `FAILED` run at the failed step. Policy, replay and the residual duplicate window: [ADR 0006](adr/0006-retries.md).

## 4. Nodes and connectors

The interfaces are in [`node.go`](../server/internal/node/node.go) ([ADR 0004](adr/0004-typed-nodes.md)):

- Every node has `Metadata`, `InputSchema`, `OutputSchema` and `ValidateConfig`.
- A `TriggerNode` adds `Poll` (and `HandleWebhook`). A `ReactionNode` adds `Execute(ctx, inputs, creds)`.
- Field types are `string`, `number` and `boolean`.

Adding a node is one file in its connector package and one line in [`connectors.go`](../server/internal/connectors/connectors.go). `/about.json` and the builder's forms are generated from the registry, so neither changes.

**Save-time validation** ([`validate.go`](../server/internal/node/validate.go)) answers `422` with an error per node when:

- the workflow has zero or several triggers, or an empty branch;
- a node has an unknown type, invalid config or no path to the trigger;
- an edge points to a missing node;
- a reference names a key that is not declared, or a node that is not an ancestor.

**Conditions** compare `left` and `right` with `equal`, `not_equal`, `greater_than`, `less_than` or `contains`. `contains` ignores case and matches any part of the text, so `{{ trigger.labels }}` contains `bug` is true for `ui,bug` (and also for a `debug` label). `contains_all` and `contains_any` take a comma-separated `right` (`bug,urgent`) and match each item like `contains`: all of them, or at least one.

A condition can come after reactions, and a branch can hold another condition, so `bug and urgent` can also be written as two nested conditions.

**What is registered on `dev`:**

| Service | OAuth2 | Triggers | Reactions |
|---|---|---|---|
| `dummy` (tests only, off unless `DUMMY_SERVICE=true`) | no | `counter` | `echo` |
| `discord` | no | `new_message` (read by the team bot, `DISCORD_BOT_TOKEN`) | `send_message`, `create_forum_thread` |
| `github` | yes | `new_issue` (outputs include `labels`, comma-separated), `new_pr`, `issue_assigned`, `review_requested`, `pr_merged` (these three read the repository's issue events), `ci_failed` (failed GitHub Actions runs; needs the `repo` scope, already requested) | `create_comment`, `create_issue`, `open_issues_summary` (count and list as text, at most 1900 characters) |
| `google` | yes | `new_gmail` (Gmail search; mails you send yourself never fire) | `send_gmail`, `create_drive_file` (text file; `drive.file` only sees files AREA created) |
| `spotify` | yes | `new_saved_track` (a song added to Liked Songs) | `add_to_playlist` |
| `notion` | yes | `new_page` (a page added to a database) | `create_page` |
| `openweather` | no | `temperature_above` (once per crossing), `rain_forecast` (once per spell of rain in the next X hours) | — |
| `timer` | no | `every_interval`, `every_day` (HH:MM in a stated time zone; missed days start one run) | — |
| `email` | no | — | `send` |

Outbound calls are guarded:

- **Discord:** only accepts `https://discord.com/api/webhooks/<id>/<token>` (or `discordapp.com`), checked at save time and before every call. It does not follow redirects and keeps the token out of errors. `new_message` reads `GET /channels/{id}/messages?after=<cursor>` with the team bot's token: `channel_id` must be digits only (checked at save time and before every call), messages from bots and webhooks are ignored so a workflow posting to its own channel cannot start itself again, and the token never appears in errors or logs. Limit: any AREA user can read the channels the team bot was invited to (on staging, only the team server).
- **GitHub:** validates `owner/name`, reads at most 8 MiB, and fails at once on an empty token. `create_issue` refuses the repository a `new_issue` trigger of the same workflow watches, otherwise each issue it opens would start the workflow again. This is checked on save (422 on that step), including `{{ trigger.repo }}`, and again before each run once references are resolved (the step fails and nothing is created). Reactions opt in through `node.LoopChecker`.
- **Email:** sends from `SMTP_FROM` through the server's SMTP account. `to` must be one bare address with no `{{ }}`, checked at save time and before sending; `subject` and `body` may use references, and line breaks in the subject become spaces. `to` must also be the workflow owner's verified e-mail (F-22), checked at save time (HTTP 422) and again before each send, where a refusal fails the step without sending. Otherwise anyone could use the server's SMTP account to send spam once it is a real mail server. We chose this over a per-user hourly limit because a limit still lets each account send some spam, and the owner-only rule needs no counter.
- **Google:** `send_gmail` takes one bare `to` address with no `{{ }}`, like Email, and sends from the linked Gmail account. `new_gmail` adds `-in:sent` to the search, so a workflow that mails its owner cannot start itself again. A 401, or a 403 for missing scopes, is not retried: the user must link Google again.
- **Spotify:** the Spotify app only works while its owner has an active Premium subscription (Spotify answers 403 to every call otherwise, shown as an error that says so), so the team app must belong to a Premium account. Playlist and song accept an ID, a `spotify:` URI or an `open.spotify.com` link, and are reduced to the 22-character ID before going into the URL. While the Spotify app is in Development Mode, only accounts listed in the dashboard can use it: Spotify answers 403 "not registered" for the others, shown as an error that says so. To add one (evaluators included, before the defense): developer.spotify.com/dashboard > the app > User Management > add the name and the e-mail of their Spotify account (at most 5 accounts per app). Spotify also refuses `localhost` in redirect URIs, so a local setup uses `http://127.0.0.1:8080` (see `.env.example`).
- **Notion:** a database must be shared with the integration, either by selecting it when linking Notion or later in Notion (database menu > Connections); otherwise Notion answers 404, shown as an error that says so. The database accepts its ID (with or without dashes) or its link, reduced to the 32-character ID. Notion rounds `created_time` down to the minute, so the `new_page` cursor keeps that time plus the IDs already seen in that minute. `create_page` looks up the database's title column first, because it can have any name (`Name`, `Nombre`...). Calls use `Notion-Version: 2022-06-28`.
- **OpenWeather:** uses the server's `OPENWEATHER_API_KEY`, never a node config. The key is kept out of errors and logs. Each workflow calls OpenWeather at most every 10 minutes (its data changes about that often), which keeps many workflows inside the free plan's 60 calls a minute. A location is a city or `lat` and `lon`, with no `{{ }}`. `temperature_above` fires again only after the temperature falls 0.5 °C below the threshold, so it does not fire on every small change around it.

## 5. Sessions and the clients

**Sessions** ([`auth/handlers.go`](../server/internal/auth/handlers.go)):

- Login returns a JWT (`JWT_TTL`: 1 h by default, 12 h in `.env.example`) in two places: the body, as a Bearer token for the mobile client, and an `area_session` HttpOnly cookie for the web.
- Cookie-authenticated requests that change state must carry the CSRF header, otherwise `403`. A browser cannot add that header cross-site without a CORS preflight, and CORS only allows `CORS_ORIGINS`.
- There is no refresh token for the session: when the JWT expires, the user logs in again.
- **Google sign-in** ([`sso/google.go`](../server/internal/sso/google.go)): the browser goes to `GET /auth/google/start` and comes back from Google to `GET /auth/google/callback`, which checks `state`, the binding cookie, PKCE and the ID token (signature, issuer, audience, expiry, nonce), then sets the same `area_session` cookie and redirects to the web client's `/auth/google/callback` (with `?error=<code>` on failure). The account is found by `google_sub`, else by an e-mail Google says is verified, else created; an e-mail Google has not verified is always refused, even for an account that is already linked, and linking an account that was never confirmed drops its password. GitHub is never a sign-in identity: it offers OAuth2 but not OIDC.
- **Google sign-in on Android** ([`sso/mobile.go`](../server/internal/sso/mobile.go)): the app gets the Android client ID and a nonce from `GET /auth/google/mobile` and runs the code flow itself in a Custom Tab, with PKCE S256, `state` and that nonce kept in memory for that one sign-in. Google redirects to `com.areamobile:/oauth2redirect`; the app rejects a redirect with another `state` or with no sign-in waiting, trades the code for an ID token, and sends it with the nonce to `POST /auth/google/mobile`. The server only accepts a nonce it issued, in Redis for 10 minutes and deleted as it is used, so a leaked ID token cannot sign in again. It checks the token like the web callback does, with the Android client (`GOOGLE_ANDROID_CLIENT_ID`) as audience, applies the same account rules, and answers with the JWT in the body (`409 unverified_email` for an unverified e-mail).

This diagram shows the Google sign-in of the web client with PKCE, and what Redis keeps between the two requests.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as api
    participant R as Redis
    participant G as Google
    participant P as PostgreSQL

    B->>A: GET /auth/google/start
    A->>R: SET sso:state:sha256(state), 10 min
    Note over R: verifier, nonce,<br/>hash of the<br/>binding cookie
    A-->>B: redirect: state, nonce, code_challenge<br/>+ binding cookie
    B->>G: the user signs in
    G-->>B: redirect with code and state
    B->>A: GET /auth/google/callback<br/>+ binding cookie
    A->>R: GETDEL the state, so it works once
    A->>G: code + code_verifier
    G-->>A: ID token
    Note over A: checks signature,<br/>issuer, audience,<br/>expiry and nonce
    A->>P: find, link or create the user
    A-->>B: redirect to the web client<br/>+ area_session cookie
```

**Web** (React, TypeScript, Vite, TanStack Query, served by nginx with an SPA fallback and `nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy` headers):

- The API client and its types are generated from `openapi.yaml`.
- Any `401` clears the cached user and sends the user to login.
- The dashboard polls a run every 3 s while it is `PENDING` or `RUNNING`, and stops once it ends.

**Android** (React Native 0.88, built in Docker into `AREA.apk`): the user sets the server URL, checked with `GET /ping` (5 s timeout), then creates an account or signs in, with a password or with Google (see Sessions above) and uses the Bearer token. It lists the workflows with a switch to enable or pause each one, shows each workflow's runs and their steps, and lists the services from `/about.json` with the ones already linked. The builder is web only, as planned in [FEATURES.md](FEATURES.md).

## 6. Persistence

PostgreSQL holds all state. Migrations live in [`server/internal/db/migrations`](../server/internal/db/migrations) and the api applies them at start. The diagram of every table and column is in [ERD.md](ERD.md).

| Table | Holds | Unique keys that matter |
|---|---|---|
| `users` | Accounts (email lowercased, Argon2id hash, `google_sub` of the linked Google account) | `email`, `google_sub` |
| `email_verifications` | Hashes of verification links, never the link itself | `token_hash` |
| `user_services` | Linked services: tokens encrypted with AES-256-GCM, expiry, granted scopes | `(user_id, service)`: one link per service, upserted on relink |
| `workflows` | Owner, `enabled`, `poll_cursor` | — |
| `nodes` | Type, kind, config of each step | `(workflow_id, key)`: the stable key `{{ key.field }}` points to, and the upsert on save |
| `edges` | Links between nodes, with the branch of a condition | `(from_node_id, to_node_id)` |
| `runs` | One row per trigger event: status, trigger payload, error | `(workflow_id, external_event_id)`: **event dedup**, a polled event starts one run however often it is seen |
| `run_steps` | One row per node per run: status, output, error, `idempotency_key` | `(run_id, node_id)`: **step dedup**, a run delivered twice updates its steps instead of adding new ones |

Two more guards are not unique keys:

- The claim is a conditional `UPDATE ... WHERE status = 'PENDING'`, so only one worker runs a run.
- The index `(status, created_at)` keeps the recovery sweep's query cheap.

Every row hangs from `users` with `ON DELETE CASCADE`, so deleting an account or a workflow removes its runs and steps.

**Backups.** The `backup` container ([`scripts/backup.sh`](../scripts/backup.sh)) runs `pg_dump` every `BACKUP_INTERVAL` into a folder of the host and keeps the newest `BACKUP_RETENTION` files. `./restore.sh <file>` replaces the database with one of them ([README](../README.md#backup-and-restore)). The worst-case data loss is one interval. Redis is not backed up, because losing it loses no run: after a restore the sweep publishes the `PENDING` runs again. Besides the run IDs it only holds the temporary OAuth and sign-in state and the attempt counters (3.2), so at worst a user starts a link or sign-in again and the limits count from zero. The container does not receive the server's keys, so a backup never contains them.

## 7. Timeouts

Every network wait that can hang has a bound. `context.WithoutCancel` is used on purpose where stopping halfway would lose data.

| Where | Value | Why |
|---|---|---|
| HTTP server `ReadHeaderTimeout` ([`main.go`](../server/cmd/area/main.go)) | 5 s | A client that sends headers slowly cannot hold a connection open (Slowloris) |
| HTTP server shutdown | 10 s | Requests in flight finish on `SIGTERM`, but a stuck one cannot block the stop |
| Scheduler lock queries (`queryTimeout`) | 5 s | A hung network cannot freeze the leader loop |
| Scheduler lock retry (`SCHEDULER_LOCK_RETRY`) | 500 ms | A standby scheduler takes over quickly when the leader dies |
| Scheduler poll interval (`SCHEDULER_POLL_EVERY`) | 30 s | Fresh enough for a demo, well under GitHub's rate limit |
| One `Poll` call (`pollTimeout`) | 30 s | One slow service cannot hold up every other workflow |
| `/healthz` checks, OIDC provider included (`health.timeout`) | 800 ms, all in parallel | The endpoint answers in under 1 s even when Google or a dependency hangs. Google down only makes the status `degraded` (200): local login and runs keep working |
| HTTP clients of the GitHub, Google, Spotify, Notion, Discord and OpenWeather connectors, of the OAuth providers and of Google sign-in | 10 s each | An external API that does not answer fails the step instead of blocking a worker |
| SMTP send (`mail`), for register, verify-email and `email.send` | 10 s | A hung mail server cannot block a request, and fails the workflow step instead of blocking a worker |
| Worker `XREADGROUP` block | 1 s | Consumers notice a stop within a second |
| Worker sweep and reclaim (`SweepEvery`, `StaleAfter`) | 30 s | Longer than a normal run's wait in the queue, so healthy runs are not republished |
| Worker retry tick (`RetryEvery`) | 1 s | Due retries are enqueued within a second of their time |
| Retry backoff (`RETRY_BASE_DELAY`, `RETRY_MAX_DELAY`, `RETRY_MAX_ATTEMPTS`) | 2 s doubling, capped at 1 min, 5 attempts: waits of 1–2, 2–4, 4–8 and 8–16 s | A short outage or rate limit is absorbed, a permanent one fails after 15 to 30 s of waiting ([ADR 0006](adr/0006-retries.md)) |
| Worker run execution (`RUN_TIMEOUT`) | 5 min (`WithoutCancel`, then this deadline) | A claimed run finishes even while the worker stops, but cannot run forever. A run still `RUNNING` 30 s past it lost its worker and the sweep marks it `FAILED` |
| Saving refreshed tokens (`persistTimeout`) | 5 s, `WithoutCancel` | The provider has already rotated the token, so the save must not be cancelled with the request, but it cannot hang either |
| Token refresher tick / window | 1 min / 10 min | Tokens are renewed before they expire, with margin for a missed tick |
| Token expiry leeway | 1 min | A token about to expire is refreshed before use rather than failing mid-call |
| OAuth state (Redis) | 10 min | Enough to complete a consent screen, short enough to limit replay |
| Email verification link | 24 h | |
| JWT session (`JWT_TTL`) | 1 h default, 12 h in `.env.example` | Short sessions limit a stolen token; 12 h avoids logging in again during a demo day |
| Web run polling | 3 s, only while active | Live step status without polling finished runs |
| Mobile connection check | 5 s | The settings screen answers instead of spinning on a wrong URL |

## 8. What changed from v1, and why

| v1 said | v2 (on `dev`) | Why | Follow-up |
|---|---|---|---|
| Hooks by polling **and** webhooks, SSRF-safe webhook receiver | Polling only. `HandleWebhook` is in the interface, but no route calls it | No public URL in development, so GitHub cannot deliver webhooks, and polling with a cursor and the unique key gives the same runs ([ADR 0009](adr/0009-polling-triggers.md)) | Webhooks only if the server gets a public URL |
| Google OIDC sign-in with account linking on `email_verified`; HTTP 409 when unverified | Google sign-in on the server (F-02a), linking on `email_verified` as planned. An unverified e-mail redirects to the web client with `?error=unverified_email` instead of answering 409. The Android app signs in through `POST /auth/google/mobile` (F-02c), which answers 409 as planned | The browser follows the callback as a page load, so a 409 JSON body would leave the user on an API page ([ADR 0008](adr/0008-google-sign-in.md)) | — |
| Tokens stored with AES | AES-256-GCM behind `sealToken`/`openToken` (F-03), key from `TOKEN_ENCRYPTION_KEY`, rotation with `make rotate-token-key`. Each token is also bound to its row and column | The binding stops a ciphertext copied into another user's row from decrypting ([ADR 0007](adr/0007-token-encryption.md)) | — |
| Bounded retries with backoff, then a DLQ, then replay | All three are in the server ([ADR 0006](adr/0006-retries.md)): retries (F-04), `DEAD` runs as the dead-letter store and replay from the failed step (F-05). The web lists dead runs at `/runs/dead` with their step timeline and a Replay button (F-06) | Retries came first, the DLQ and replay build on the stored attempts | — |
| `/healthz` under 1 s checking PostgreSQL, Redis, workers and OIDC | `/healthz` checks PostgreSQL, Redis, workers, the scheduler and Google's JWKS in 800 ms (F-10, F-29). Google down gives `degraded` with 200, not 503. `GET /ping` answers `pong` without checking dependencies | Local login and runs work without Google, so its outage should not make AREA look down. `/ping` is enough for the mobile client to recognise an AREA server | — |
| Each run walks a DAG | A tree: one trigger, no empty branch, no node with two parents; conditions may follow reactions and nest | It covers the required workflows. A general DAG needs joins, which no requirement uses | — |
| Clients: one contract for web and mobile | Same OpenAPI contract. The web uses the cookie and the CSRF header (generated client, `orval`), and mobile uses the Bearer token from the same login | An HttpOnly cookie keeps the token away from scripts in the browser, and a mobile app has no cookie jar to protect | — (mobile login and screens are built) |
| Web run status | Polling every 3 s while a run is active | Simpler than server-sent events, and live enough for a run that takes seconds | — |

Known limits carried over from v1 and still true:

- Delivery is at least once. A crash between an external call and its `run_steps` write can repeat that one side effect.
- The sweep can publish a run twice during a long outage. The claim drops the copy.
