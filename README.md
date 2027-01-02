# AREA

[![CI](https://github.com/polcortadellas/AREA/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/polcortadellas/AREA/actions/workflows/ci.yml?query=branch%3Amain)

AREA: an IFTTT/Zapier-style automation platform (Go server, React web client, React Native Android client).

## Milestone 1 deliverables

- Technology selection: [back-end](docs/tech-selection/backend-selection.md), [front-end](docs/tech-selection/frontend-selection.md), [persistence](docs/tech-selection/persistence-selection.md)
- Spikes: [`spikes/`](spikes/) and the comparison in [`spikes/DISTANCE.md`](spikes/DISTANCE.md)
- [Recommendation](decision/RECOMMENDATION.md)
- [Features and additional requirements](docs/FEATURES.md)
- [Technical questions](docs/TECHNICAL_QUESTIONS.md)
- [Architecture](docs/ARCHITECTURE.md) (as built, v2; the plan is [v1](docs/ARCHITECTURE-v1.md))
- [Project plan and WBS](planning/project-wbs.md) (management method in section 2) and the [board](planning/board-project.md)
- Architecture decision records: [`docs/adr/`](docs/adr/)
- Milestone 1 snapshot in Word, frozen and not updated (the Markdown files above are the current versions): [architecture](planning/AREA_System_Architecture_and_Options_Evaluation.docx), [features](planning/AREA_Feature_Prioritisation_and_Catalogue_Selection.docx), [plan and WBS](planning/AREA_Milestone_1_Project_Plan_and_WBS.docx)

## Milestone 2 deliverables

- [Updated plan, change analysis and catalogue lock](planning/M-25-plan-update-and-change-analysis.md)
- [Architecture as built (v2)](docs/ARCHITECTURE.md), with the Milestone 1 version kept in [ARCHITECTURE-v1.md](docs/ARCHITECTURE-v1.md)
- [MVP demo workflow](#mvp-demo-a-bug-report-reaches-discord-and-e-mail)

## Security evidence

Each note gives the attack scenario, the commands to reproduce it, the results and the limits.

- [SEC-CRYPTO](docs/security/SEC-CRYPTO.md): linked-service tokens encrypted in the database
- [SEC-DEPS](docs/security/SEC-DEPS.md): known vulnerabilities in dependencies and images
- [SYS-SECRETS](docs/security/SYS-SECRETS.md): no secret in the repository, the images or the logs
- [SEC-AUTH](docs/security/SEC-AUTH.md): login and registration rate limits, redirect, callback and code protections (outside the catalogue selection)

## Final documentation

| Document | What it answers |
|---|---|
| [Architecture (final)](docs/ARCHITECTURE.md) | Roles, how a run happens (outbox, claim, retries, dead letters), connectors, sessions, persistence, every timeout, and what changed from v1 |
| [Database schema (ERD)](docs/ERD.md) | Every table, column and key, checked against the migrations |
| [Rubric traceability matrix](docs/TRACEABILITY.md) | For each acceptance criterion: where to observe it and the evidence |
| [Architecture decision records](docs/adr/README.md) | Nine decisions with their alternatives, consequences and the product under the rejected option |
| [Defense notes](docs/defense/) | Each member's decision, from the need to the observed result |
| [Demo script](docs/defense/demo-script.md) | The live demos: order, accounts, expected result and what to do if one fails |
| Security evidence: [SEC-CRYPTO](docs/security/SEC-CRYPTO.md), [SEC-DEPS](docs/security/SEC-DEPS.md), [SYS-SECRETS](docs/security/SYS-SECRETS.md), [SEC-AUTH](docs/security/SEC-AUTH.md) | Encryption at rest, the dependency gates, secret handling and login abuse, with their verification |
| [Accessibility audit](docs/ACCESSIBILITY.md) | How both clients were checked against WCAG AA, what was fixed and the limits |
| [Releases and deployment](docs/RELEASE.md) | How to release, redeploy, provoke a rollback and set up staging |
| [Features and acceptance criteria](docs/FEATURES.md) | The MoSCoW scope, the catalogue features and the Definition of Done |
| [How to contribute](HOWTOCONTRIBUTE.md) | Adding a service, an Action or a REAction |
| [Final plan](planning/final-plan.md) and [post-mortem](docs/POST_MORTEM.md) | What was planned, what actually happened, why, and what we would do differently |
| [Dogfooding](docs/DOGFOODING.md) | The workflows the team uses itself |
| Demos: [MVP](#mvp-demo-a-bug-report-reaches-discord-and-e-mail), [multi-step](#multi-step-demo-follow-up-of-a-failed-ci-run) | Step by step, with the expected result |

## Services

8 services with 14 Actions and 10 REActions. `/about.json` lists the same ones, generated from the code.

| Service | Account | Actions | REActions |
|---|---|---|---|
| GitHub | OAuth2 | `new_issue`, `issue_assigned`, `new_pr`, `review_requested`, `pr_merged`, `ci_failed` | `create_issue`, `create_comment`, `open_issues_summary` |
| Google | OAuth2 | `new_gmail` | `send_gmail`, `create_drive_file` |
| Spotify | OAuth2 | `new_saved_track` | `add_to_playlist` |
| Notion | OAuth2 | `new_page` | `create_page` |
| Discord | Team bot and webhooks | `new_message` | `send_message`, `create_forum_thread` |
| OpenWeather | API key of the server | `temperature_above`, `rain_forecast` | |
| Timer | None | `every_interval`, `every_day` | |
| E-mail | None | | `send` |

## Repository layout

| Folder | What | Lint / type-check |
|---|---|---|
| [`server/`](server/) | Go application server, one binary with three roles (`ROLE=api\|scheduler\|worker`), entry point `cmd/area` | golangci-lint (config in `server/.golangci.yml`), gofmt + goimports |
| [`web/`](web/) | React + Vite + TypeScript web client | ESLint, `tsc`, Prettier |
| [`mobile/`](mobile/) | React Native + TypeScript Android client | ESLint, `tsc`, Prettier |

Prettier settings are shared from the root [`.prettierrc.json`](.prettierrc.json).

## Development

Requirements: Go 1.26+, [golangci-lint](https://golangci-lint.run/welcome/install/) v2, [sqlc](https://docs.sqlc.dev/en/latest/overview/install.html) (only to run `make generate`), Node.js 22.11+.

```bash
make install   # download Go modules and npm packages
make lint      # every linter and type-check; must exit 0 before opening a PR
make format    # auto-fix formatting in all three modules
```

Each module can also be checked on its own: `make lint-server`, `make lint-web`, `make lint-mobile`, and `make lint-api` for the OpenAPI contract ([`server/api/openapi.yaml`](server/api/openapi.yaml)). `make secrets` runs the same Gitleaks scan of the full Git history as CI. It needs Docker, and the allowlists are in [`.gitleaks.toml`](.gitleaks.toml).

Every pull request runs [`ci.yml`](.github/workflows/ci.yml): the same linters, type-checks and tests (the server tests use a PostgreSQL service), plus the server and web Docker builds. Changes under `mobile/` also build the APK ([`android.yml`](.github/workflows/android.yml)).

To add a service, an Action or a REAction, follow [HOWTOCONTRIBUTE.md](HOWTOCONTRIBUTE.md).

## Installation Process

Requirements: Docker with Docker Compose v2.

```bash
make env                  # creates .env from .env.example with random secrets
docker compose up --build # add -d to run it in the background
```

The first build takes a while: the Android APK is compiled inside Docker (on Apple Silicon it runs under x86_64 emulation).

### Send real e-mails

By default Mailpit catches every e-mail, so nothing leaves your machine. To use a real provider, set these in `.env` and run `docker compose up -d`:

```bash
SMTP_HOST=<SMTP_HOST>
SMTP_PORT=587
SMTP_USERNAME=<USERNAME>
SMTP_PASSWORD=<PASSWORD>
SMTP_FROM=AREA <SENDER_ADDRESS>
```

- The sender must be an address that the provider lets you use.
- The password is only sent over TLS (STARTTLS). If the server does not offer it, the e-mail fails. Port 465 does not work.
- With only the username or only the password, the server does not start and says which one is missing.
- If the password has a `$`, put it between single quotes.

### Google and Spotify only work for listed accounts

Both apps are in testing mode, so only the accounts listed in them can link the service. Google keeps the app in testing mode because `gmail.readonly` is a restricted scope, and publishing it needs Google's security review. Before the defense, add the evaluators' accounts:

- Google: Google Cloud console > Google Auth Platform > Audience > Test users > Add users (up to 100).
- Spotify: developer.spotify.com/dashboard > the app > User Management (up to 5).

> **Link Google again every 7 days.** While the app is in testing mode, [Google ends each authorization 7 days after the consent](https://support.google.com/cloud/answer/15549945). From then on the Gmail and Drive steps and triggers fail until the user links Google again on the **Services** page. Do it the day before a demo.

## Usage

| What | Where |
|---|---|
| API | http://localhost:8080 (`GET /ping` answers `pong`) |
| Services, actions and reactions | http://localhost:8080/about.json |
| API documentation (Swagger UI) | http://localhost:8080/docs (raw contract: `/openapi.yaml`) |
| Web client | http://localhost:8081 |
| Android APK download | http://localhost:8081/AREA.apk (linked at the bottom of every web page; 404 until the APK build has finished) |
| Mailpit (inbox for confirmation e-mails) | http://localhost:8025 |
| Android APK | `./dist/AREA.apk` (written by the `android-builder` container, which then exits) |

PostgreSQL and Redis are only reachable from inside the Compose network. Host ports can be changed in `.env`.

```bash
make up        # docker compose up --build -d
make up-back   # server roles and infrastructure only, skips the Android APK build
make up-front  # up-back plus the web client
make logs      # follow the logs of every container
make down      # stop the stack (data volumes are kept)
```

> **`docker compose down -v` deletes the data.** It removes the volumes, so every user, linked service, workflow and run is lost. Use it only to start from zero, for example when a new `.env` does not match the password of the old database. The files in `backups/` stay, see [Backup and restore](#backup-and-restore).

### Use the API from a terminal

The web and Android clients use this same API. You need `curl`, `jq`, a confirmed account and a saved workflow. Every endpoint is in the [Swagger UI](http://localhost:8080/docs).

```bash
API=http://localhost:8080

# Log in. The token lasts JWT_TTL, 12 hours with .env.example
TOKEN=$(curl -fsS "$API/auth/login" -H 'Content-Type: application/json' \
  -d '{"email": "you@example.com", "password": "your-password"}' | jq -r .access_token)

# List your workflows
curl -fsS "$API/workflows" -H "Authorization: Bearer $TOKEN" | jq '.[] | {id, name, enabled}'

# Run the newest one now. The answer is 202 with the run ID, and a worker does the work
WORKFLOW=$(curl -fsS "$API/workflows" -H "Authorization: Bearer $TOKEN" | jq -r '.[0].id')
RUN=$(curl -fsS -X POST "$API/workflows/$WORKFLOW/trigger" -H "Authorization: Bearer $TOKEN" | jq -r .id)

# See how it went
curl -fsS "$API/runs/$RUN" -H "Authorization: Bearer $TOKEN" | jq '{status, error}'
```

## Releases

Every version, with its images, changelog and Android APK, is in the [GitHub Releases of polcortadellas/AREA](https://github.com/polcortadellas/AREA/releases). How to release, redeploy and roll back: [docs/RELEASE.md](docs/RELEASE.md).

## Backup and restore

The `backup` service runs `pg_dump` when the stack first starts and then every `BACKUP_INTERVAL` (15 minutes). The files go to `backups/` on your machine, outside the database container and its volume, so they survive `docker compose down -v`. The name is the UTC time of the data: `area-20261212T120000Z.dump`. The newest `BACKUP_RETENTION` (96, which is 24 hours) are kept and older ones are deleted. The settings are in `.env`.

```bash
ls backups                                   # the newest has the latest date
./restore.sh backups/area-20261212T120000Z.dump
```

`restore.sh` stops the server roles, replaces the whole database with the backup, starts them again and prints how many users, linked services and workflows came back. It also works when the tables or the whole PostgreSQL volume are gone. The backup is loaded into a second database first, so a damaged file is refused and the current data stays.

**Worst-case data loss (RPO): one `BACKUP_INTERVAL`, 15 minutes by default.** Everything written since the last backup is lost. This holds while the backups succeed: after a failure the service tries again every 10 seconds and says so in `docker compose logs backup`.

Good to know:

- **Keep a copy of `.env` somewhere else.** The backups do not contain the keys. Linked-service tokens are in the backup as they are in the database, encrypted with `TOKEN_ENCRYPTION_KEY`. Without the key that was in use at the time of the backup, users must link their services again.
- The backups hold personal data (e-mail addresses, password hashes, workflow settings), so only the owner of the folder can read them, and Git ignores them.
- They are on the same disk as the stack. To survive a disk failure, point `BACKUP_DIR` to another disk.
- A restore takes the triggers back to where they were at the backup, so events since then can run their workflows a second time.
- If a table with user data (`users`, `user_services`, `workflows`, `nodes` or `edges`) is missing, the service stops making backups, so incomplete files do not push out the good ones. If the whole volume is deleted, the api creates empty tables and the backups go on: restore before the good ones reach the retention limit.

`make test-backup` checks all this in a separate Compose project, as CI does: it destroys each of these tables in turn and then the volume, and compares the data after each restore.

## MVP demo: a bug report reaches Discord and e-mail

A GitHub issue labelled `bug` posts a message to Discord and sends an e-mail; any other issue only posts a short note to Discord.

You need:

- a GitHub OAuth app, with `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env` and the callback URL `http://localhost:8080/services/github/callback`;
- a GitHub repository you can open issues on;
- a Discord webhook URL (channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL). It is a secret: paste it only in the builder.

1. Start the stack (`make env`, then `make up`), sign up at http://localhost:8081 and confirm the account from the e-mail in Mailpit (http://localhost:8025).
2. In **Services**, click **Link github** and accept on GitHub.
3. Create a workflow:
   - **Trigger:** service `github`, action `github.new_issue`, `repo` = `owner/name` of your repository.
   - Click **Add condition (If / Else)**, then remove *Reaction 1*: nothing runs before the condition. Left operand `{{ trigger.labels }}`, operator **Contains**, right operand `bug`.
   - **True branch:** `discord.send_message` with your webhook URL and content `Bug #{{ trigger.number }}: {{ trigger.title }} {{ trigger.url }}`; then **Add reaction to True branch**: `email.send` to the address you signed up with (the only one AREA sends to, see [ARCHITECTURE §4](docs/ARCHITECTURE.md#4-nodes-and-connectors)), subject `New bug: {{ trigger.title }}`, body `{{ trigger.url }}`.
   - **False branch:** `discord.send_message` with the same webhook URL and content `Not a bug: {{ trigger.title }}`.
4. Save it and wait 30 seconds: the first poll only records where the repository stands, so older issues do not fire.
5. Open an issue with the `bug` label. Within 30 seconds the message appears in Discord, the e-mail in Mailpit, and the run in the workflow history with the False branch skipped.
6. Open an issue without the label: only the False branch runs, and its note appears in Discord.

## Multi-step demo: follow-up of a failed CI run

When CI fails on our repository, the team hears about it in Discord. When it fails on `dev`, AREA also opens a GitHub issue to track it, posts its link in Discord and keeps a log file in Google Drive. That is four chained REActions over three services, with a condition in the middle.

| Step | Node | Uses |
|---|---|---|
| Trigger | `ci`: `github.ci_failed` on the repository | |
| 1 | `alert`: `discord.send_message` | `{{ ci.workflow }}`, `{{ ci.branch }}`, `{{ ci.actor }}`, `{{ ci.url }}` |
| Condition | `on_branch`: `{{ ci.branch }}` **equal** `dev` | true goes on to step 2, false only posts a short note (`other_branch`) |
| 2 | `issue`: `github.create_issue` | `{{ ci.commit }}`, `{{ ci.url }}` and `{{ alert.message_id }}`, made before the condition |
| 3 | `followup`: `discord.send_message` | `{{ issue.number }}`, `{{ issue.url }}` |
| 4 | `log`: `google.create_drive_file` | `{{ ci.commit }}`, `{{ issue.url }}` |

You need GitHub and Google linked on the **Services** page (Google only works for the accounts added as test users, see above), a repository you can push to, and a Discord webhook URL.

1. Create the workflow with the script, or by hand in the builder with the nodes of the table (the **Insert {{ node.key }}** menu fills in the references):
   ```bash
   AREA_EMAIL=you@example.com AREA_PASSWORD=... DEMO_REPO=owner/name DEMO_BRANCH=dev \
     DEMO_WEBHOOK_URL=https://discord.com/api/webhooks/... scripts/demo-chain.sh
   ```
   `DEMO_REPO` defaults to `polcortadellas/AREA`, `DEMO_BRANCH` to `dev`, and the webhook to `DISCORD_AVISOS_WEBHOOK_URL` from `.env`.
2. Wait 30 seconds: the first poll only records where the repository stands.
3. Push a commit that breaks CI to the branch. When the run fails, within a minute: the alert in Discord, a new issue in the repository, the follow-up in Discord with the issue link, and a file named `CI failure <branch> <commit>` in Drive.
4. In the workflow history, every step of the true branch is SUCCEEDED and shows its output; `other_branch` is SKIPPED because the condition did not take it. A failure on another branch sends the alert and the note, and steps 2 to 4 are SKIPPED.

There is no limit on the number of steps: `TestLongChainOfReactions` saves and runs 25 chained reactions, and `TestFailedStepSkipsTheRest` checks that when step 2 of 4 fails, steps 3 and 4 are SKIPPED.

## Testing

```bash
# Server tests need a throwaway PostgreSQL and Redis; without them those tests are skipped.
cd server && DATABASE_URL=postgres://user:pass@localhost:5432/postgres?sslmode=disable \
  REDIS_URL=redis://localhost:6379/0 go test -race ./...
make lint   # lint of the server, web, mobile and the OpenAPI contract
```

To check the project against the rubric, `make check-features` runs the tests that the [traceability matrix](docs/TRACEABILITY.md) names, on a throwaway PostgreSQL and Redis, and prints `PASS`, `FAIL` or `MANUAL` for each criterion, with the test that fails. `MANUAL` means that the matrix names no test for it. It needs Docker, Go, Python 3 and `make install`, and it includes `make test-backup` and `make test-deploy`, which take minutes.

```bash
make check-features                    # every feature
make check-features FEATURE=ENG-RETRY  # only one (BASE is the common base)
```

The contract test ([`server/cmd/area/contract_test.go`](server/cmd/area/contract_test.go)) runs the whole API against those databases, checks every response against [`openapi.yaml`](server/api/openapi.yaml), and fails if a route is served but not documented, documented but not served, or never called by the test. It runs in CI with the other server tests.
