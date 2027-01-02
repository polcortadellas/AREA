# Rubric traceability matrix

For each acceptance criterion in [FEATURES.md](FEATURES.md) (section 4 for the catalogue and SYS-RELEASE, section 2 for the common base): where an evaluator can observe it, and the evidence that it holds. Tests named here run in CI (`ci.yml`, job `server`) against a real PostgreSQL and Redis unless marked otherwise.

Paths are from the repository root. `make up` starts the stack; the web client is on http://localhost:8081.

## Catalogue features

### ENG-ASYNC: asynchronous worker engine (Pol)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Execution continues outside the request, which answers first | **Run now** in the web client answers at once, the run appears as `PENDING` then `RUNNING` | `TestTriggerWorkflowStoresPendingRunAndQueuesIt` ([trigger_test.go](../server/internal/api/trigger_test.go)); 202 in 3 ms on average, case A in [Pol's note](defense/pol-outbox-redis-streams.md#4-evidence) |
| 2 | An existing broker carries the work, and the choice is justified | `compose.yaml` service `redis`; [queue/streams.go](../server/internal/queue/streams.go) | [ADR 0003](adr/0003-workflow-engine-broker.md); `TestEnqueueAddsRunToStream` |
| 3 | A worker can be stopped, work queued, then restarted without loss | `docker compose stop worker`, three **Run now**, `docker compose start worker` | `TestWorkersRunEachQueuedRunExactlyOnce`, `TestSweepEnqueuesStalePendingRuns`, `TestReclaimsMessagesOfADeadConsumer` ([worker_test.go](../server/internal/worker/worker_test.go)); case B in Pol's note: 20 runs, 20 e-mails |
| 4 | Third-party waits are bounded by documented timeouts | [ARCHITECTURE.md, section 7](ARCHITECTURE.md#7-timeouts) | `TestSendTimesOutOnHungServer` ([mail_test.go](../server/internal/mail/mail_test.go)); every HTTP connector sets a 10 s client timeout |
| 5 | Worker capacity is configuration | `WORKER_CONCURRENCY` in [.env.example](../.env.example) | `TestRunRejectsZeroConcurrency` ([worker_test.go](../server/internal/worker/worker_test.go)) |

### ENG-EXT: extensible Go connectors (Edu)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | A common, documented interface for validation and execution | [node/node.go](../server/internal/node/node.go), [HOWTOCONTRIBUTE.md](../HOWTOCONTRIBUTE.md) | [ADR 0004](adr/0004-typed-nodes.md); `TestRegisterAndLookup` ([registry_test.go](../server/internal/node/registry_test.go)) |
| 2 | Nodes register at start-up, apart from execution, no dynamic loading | [connectors/connectors.go](../server/internal/connectors/connectors.go), the only list of connectors | `TestRegisterPanicsOnMistakes`, `TestRegisterBuildsTheCatalogue` ([connectors_test.go](../server/internal/connectors/connectors_test.go)) |
| 3 | The commit adding the last node touches only that node and its registration | `git show --stat` on the last connector commit | Measured for the last four connectors in [Edu's note](defense/edu-typed-connector-nodes.md#4-evidence): 0 files in the engine, API, scheduler or clients |
| 4 | HOWTOCONTRIBUTE.md is reproducible; a trivial node is added from it live | [HOWTOCONTRIBUTE.md](../HOWTOCONTRIBUTE.md), "Add a REAction" (`dummy.uppercase`) | Live script in [Edu's note, section 7](defense/edu-typed-connector-nodes.md#7-show-it-live-3-minutes) |
| 5 | A new node appears in `/about.json` with no second catalogue | http://localhost:8080/about.json | `TestAboutListsNewNode` ([about_test.go](../server/internal/api/about_test.go)); the web and mobile clients read the services from it |

### ENG-RETRY: retries and dead-letter replay (Pol)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Bounded retries with growing delays, stated in advance | [ADR 0006](adr/0006-retries.md), "Policy": 5 attempts, waits of 1–2, 2–4, 4–8 and 8–16 s, capped at 1 min | `TestEngineRetriesTransientFailures` ([retry_db_test.go](../server/internal/engine/retry_db_test.go)), `TestRetryDelaysGrow` and `TestRetryDelayStaysWithinJitterBounds` ([retry_test.go](../server/internal/engine/retry_test.go)) |
| 2 | Retries do not need a broker | The wait is `runs.retry_at` in PostgreSQL, re-enqueued by the worker | `TestRetryLaterRunsAgainWhenDue` ([worker_test.go](../server/internal/worker/worker_test.go)) |
| 3 | Side effects are protected during retry, and the limit is explained | `run_steps.idempotency_key`; a `SUCCEEDED` step is not executed again | `TestReplayResumesAtTheFailedStep` ([replay_db_test.go](../server/internal/engine/replay_db_test.go)); the duplicate window is in ADR 0006 and case D of Pol's note |
| 4 | Exhausted work lands in an inspectable, replayable store | Web client, dead runs page (`/runs/dead`); `GET /runs/dead` | `TestExhaustedRunsAreDeadLettered` ([worker_test.go](../server/internal/worker/worker_test.go)) |
| 5 | The evaluator removes the cause and replays successfully | **Replay** button on a dead run; `POST /runs/{runId}/replay` | `TestReplayResumesAtTheFailedStep`; `TestFailedStepSkipsTheRest` ([chain_test.go](../server/internal/api/chain_test.go)) for steps 3 and 4 `SKIPPED` after step 2 fails |
| 6 | Policy, attempts and delays are configuration | `RETRY_MAX_ATTEMPTS`, `RETRY_BASE_DELAY`, `RETRY_MAX_DELAY` in [.env.example](../.env.example) | ADR 0006, table of variables |
| 7 | The team explains how retry, persistence and idempotence depend on each other | [ADR 0006](adr/0006-retries.md) | [Pol's note, section 5](defense/pol-outbox-redis-streams.md#5-trade-offs) |

### SEC-CRYPTO: encryption at rest (Achille)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | A dump before encryption shows what was exposed | [SEC-CRYPTO.md](security/SEC-CRYPTO.md), "Observed evidence" | Dump excerpts in that section |
| 2 | Tokens are encrypted with AES-GCM; the evaluator reads ciphertext | `docker compose exec postgres psql -U area -d area -c "select access_token_enc from user_services"` | `TestRoundTrip`, `TestEachSealUsesAFreshNonce` ([seal_test.go](../server/internal/seal/seal_test.go)); [ADR 0007](adr/0007-token-encryption.md) |
| 3 | The key lives outside source, repository and database | `TOKEN_ENCRYPTION_KEY` in `.env` only | `TestFromEnv` ([seal_test.go](../server/internal/seal/seal_test.go)); SEC-CRYPTO.md, "Protection" |
| 4 | No token appears in the logs of a full run | `make check-logs` ([scripts/check-logs.sh](../scripts/check-logs.sh)) | SEC-CRYPTO.md, "Verification"; [SYS-SECRETS.md](security/SYS-SECRETS.md), "Verification", step 4 |
| 5 | Key rotation is documented, old data included | `make rotate-token-key` | `TestResealRotatesKeyAndMigratesPlaintext` ([reseal_test.go](../server/internal/oauth/reseal_test.go)), `TestRotation` |
| 6 | One altered byte is detected and refused | Change a byte with `psql`, then run a workflow of that service | `TestAnyChangedByteIsRejected`, `TestAlteredTokenIsNeverUsed`, `TestTokenCopiedToAnotherUserIsRejected` |

### SYS-BACKUP: automated backup and restore (Keigan)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Timestamped backups on a schedule, outside the database container | `ls backups/` (service `backup` in `compose.yaml`, every `BACKUP_INTERVAL`) | [scripts/backup.sh](../scripts/backup.sh); README, "Backup and restore" |
| 2 | One documented command restores a backup | `./restore.sh backups/<file>` | [restore.sh](../restore.sh) |
| 3 | The evaluator destroys data and the product works on the restored data | Drop a table or `docker compose down -v`, then `./restore.sh` | `make test-backup` ([scripts/test-backup.sh](../scripts/test-backup.sh)), job `backup` in `ci.yml` |
| 4 | Worst-case data loss is stated and follows from the schedule | README, "Worst-case data loss (RPO): one `BACKUP_INTERVAL`" | 15 minutes with the default `BACKUP_INTERVAL` |
| 5 | Tokens in backups are encrypted | Restore a backup and read `user_services`: the tokens are ciphertext | README, "Backup and restore": tokens are in the backup as in the database; the `backup` container never receives the key ([ARCHITECTURE.md, section 6](ARCHITECTURE.md#6-persistence)) |

### ENG-ADR: architecture decision records (Edu and all)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | At least three significant ADRs, one on the engine, each saying why | [docs/adr/](adr/README.md): 9 records, 0003 on the engine | Each has a "Why a record" section |
| 2 | Context, real alternatives, decision, accepted consequences | Every record | Sections "Context", "Alternatives considered", "Decision", "Consequences" |
| 3 | Rejected options are rejected for this project | "Alternatives considered" tables | e.g. ADR 0007 keeps a secrets manager as the right answer for a real deployment |
| 4 | Dated, with a status; superseded ones point to their replacement | [adr/README.md](adr/README.md) index | ADR 0003 points to ADR 0009 for its webhook part |
| 5 | Any member can describe the product under a rejected option | "Under the main alternative" in every record | Defense notes, section 6: [Pol](defense/pol-outbox-redis-streams.md#6-what-if-you-had-chosen-the-rejected-option), [Edu](defense/edu-typed-connector-nodes.md#6-what-if-you-had-chosen-the-rejected-option), [Achille](defense/achille-token-encryption.md#6-what-if-you-had-chosen-the-rejected-option), [Keigan](defense/keigan-react-react-native.md#6-what-if-you-had-chosen-the-rejected-option) |

### SEC-DEPS: dependency vulnerability scanning (Edu, with Achille)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Scanning runs on every contribution, server and both clients | [security.yml](../.github/workflows/security.yml): `govulncheck`, `npm audit` (web, mobile), Trivy | GitHub Actions history of any PR |
| 2 | A stated threshold blocks contributions | `npm audit --audit-level=high`, Trivy `--severity HIGH,CRITICAL --exit-code 1` | [SEC-DEPS.md](security/SEC-DEPS.md), "Protection" (threshold) and "Observed evidence" (a failure we provoked, and two real ones fixed by PRs #194 and #221) |
| 3 | The current report is reachable; the worst open finding is explained | Actions tab, workflow **Security** | SEC-DEPS.md, "Verification" |
| 4 | Accepted findings record rationale and compensating measures | SEC-DEPS.md, "Protection" (unblocking a pull request) | None is accepted now; the table there says so |
| 5 | The team explains how a new vulnerability reaches it | Weekly scheduled run (Mondays 06:00 UTC) in `security.yml`; Dependabot alerts in the Security tab | SEC-DEPS.md, "Protection" (how a new vulnerability reaches us) |

### SYS-HEALTH: dependency health checks (Pol)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | One endpoint reports PostgreSQL, Redis, OIDC and the workers separately | `curl -s localhost:8080/healthz` | `TestHealthyWithAFreshConsumerAndTheLock`, `TestOIDCProvider` ([health_test.go](../server/internal/health/health_test.go)) |
| 2 | A required dependency failure gives a failing status | `docker compose stop redis`, then `/healthz` | `TestRedisDownNamesRedis` |
| 3 | Stopping the database is identified | `docker compose stop postgres`, then `/healthz` | `TestPostgresDownNamesPostgres` |
| 4 | Answers within one second | `time curl -s localhost:8080/healthz` | 800 ms per check, in parallel ([ARCHITECTURE.md, section 7](ARCHITECTURE.md#7-timeouts)) |
| 5 | No secret, connection string or stack trace | The `/healthz` body | Each check is one word (`ok`, `down`, `timeout`); the error itself only goes to the log ([health.go](../server/internal/health/health.go)) |

### SYS-SECRETS: secrets management and scanning (Achille)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Secret scanning of content and history is clean | `make secrets`; job `secrets` in `ci.yml` (Gitleaks over the full history) | [SYS-SECRETS.md](security/SYS-SECRETS.md), "Verification", step 1; [.gitleaks.toml](../.gitleaks.toml) allowlists, each with a reason |
| 2 | A complete `.env.example` with descriptions and placeholders | [.env.example](../.env.example) | Every variable `compose.yaml` reads is listed there (checked on 2026-12-27) |
| 3 | A fresh clone configured from it starts the product | `make env && docker compose up --build` | README, "Installation Process"; SYS-SECRETS.md, "Verification", step 2 |
| 4 | Secrets reach containers through the environment only | `compose.yaml` `x-server-env`; `docker image inspect area-server` | SYS-SECRETS.md, "Verification", step 3; SEC-CRYPTO.md, "Protection" (key provisioning) |
| 5 | No secret in any service log | `make check-logs` | SYS-SECRETS.md, "Verification", step 4; [scripts/check-logs.sh](../scripts/check-logs.sh); connector tests check that tokens and keys stay out of errors |

## Outside the catalogue selection

Additional work: it is not part of the 9 selected features or their 15 points.

### SYS-RELEASE: tagged releases, deployment and rollback (Pol)

| # | Criterion | Where observed | Evidence |
|---|---|---|---|
| 1 | Every integration into `main` builds the server and web images once, tagged with their commit, and the evaluator pulls one | `docker pull ghcr.io/polcortadellas/area-server:<commit>` | [release.yml](../.github/workflows/release.yml), job `images`. **Pending:** seen so far on tags only, the first push to `main` comes with the final merge (#187) |
| 2 | A version tag produces a release with its images, the APK and a changelog | [GitHub Releases](https://github.com/polcortadellas/AREA/releases) | `v0.9.0-rc3`, from [this run](https://github.com/polcortadellas/AREA/actions/runs/51835652680) |
| 3 | Staging runs published images, never builds, and reports its version and commit | `GET /version` on staging, compared with the release page | [compose.release.yaml](../compose.release.yaml), [deploy.sh](../deploy/deploy.sh); `/version` answered `v0.9.0-rc3` and its commit |
| 4 | A deployment whose check fails is stopped and the previous release comes back by itself | Actions history, or live as in [RELEASE.md](RELEASE.md#provoke-a-rollback) | `v0.9.0-rc2`, broken on purpose: [failed deployment](https://github.com/polcortadellas/AREA/actions/runs/51644664316/job/159642799031), `v0.9.0-rc1` was back; `make test-deploy` in CI |
| 5 | One documented action redeploys any earlier release | Actions > **Deploy to staging** > Run workflow ([RELEASE.md](RELEASE.md#redeploy-an-earlier-release)) | `make test-deploy` redeploys an earlier release ([test-deploy.sh](../scripts/test-deploy.sh)). On staging, from GitHub: `v0.9.0-rc4` was running, [`v0.9.0-rc3` was put back](https://github.com/polcortadellas/AREA/actions/runs/52406350532) and then [`v0.9.0-rc4` again](https://github.com/polcortadellas/AREA/actions/runs/52406518390) |
| 6 | A live badge in the README shows the state of `main` and leads to its latest run | Top of the [README](../README.md) | [ci.yml](../.github/workflows/ci.yml) |

### SEC-AUTH: registration and login resist abuse (Edu)

Pending the evaluator's acceptance. Its criteria are the ones below, not in FEATURES.md.

| # | Criterion | Where to observe | Evidence |
|---|---|---|---|
| 1 | Exact redirect allow list, a close but invalid target is rejected | Google Cloud and GitHub consoles hold the list | [SEC-AUTH.md, section 1](security/SEC-AUTH.md#1-exact-redirect-targets): Google answers `redirect_uri_mismatch` to four close targets |
| 2 | An unsolicited or replayed callback is rejected | `/auth/google/callback?state=madeup` | `TestCallbackStateWorksOnce`, `TestCallbackStateIsSingleUse`; [section 2](security/SEC-AUTH.md#2-unsolicited-or-replayed-callbacks) |
| 3 | Code interception is mitigated and explained | `code_challenge_method=S256` in the Google URL | `TestStartRedirectsToGoogleWithPKCEAndNonce`; [section 3](security/SEC-AUTH.md#3-authorization-code-interception) |
| 4 | The same protections on mobile | Android login and Google sign-in | `TestMobileSignInNonceWorksOnce`, [googleFlow.test.ts](../mobile/src/features/auth/google/googleFlow.test.ts); [section 4](security/SEC-AUTH.md#4-the-same-protections-on-mobile) |
| 5 | Registration and login are rate limited with documented limits | `AUTH_LIMIT_*` in `.env.example` | `TestLoginIsLimitedPerAccount`, `TestRegisterIsLimitedPerAccount` ([ratelimit_test.go](../server/internal/auth/ratelimit_test.go)) |
| 6 | 429 and `Retry-After`, seen by replaying the attack loop | `scripts/attack-login.sh someone@example.com 15` | Before and after outputs in [section 5](security/SEC-AUTH.md#5-rate-limits-on-registration-and-login) |
| 7 | No permanent lockout, recovery stated | Wait for `Retry-After`, then log in | `TestTheWindowExpiresOnItsOwn`; [section 6](security/SEC-AUTH.md#6-nobody-is-locked-out-for-good) |
| 8 | Attempts logged with address and time, never the password; two indicators | `docker compose logs api \| grep 'auth:'` | `TestAttemptsAreLoggedWithoutSecrets`; [section 7](security/SEC-AUTH.md#7-what-is-recorded-and-attack-indicators) |

## Common base (FEATURES.md, section 2)

| Feature | Where observed | Evidence |
|---|---|---|
| Local auth, e-mail confirmation and OIDC | Web: **Register**, link in Mailpit (http://localhost:8025), **Sign in with Google** | `TestRegisterVerifyLogin` ([service_test.go](../server/internal/auth/service_test.go)), `TestCallbackSignsInAndSetsSession` ([sso/google_test.go](../server/internal/sso/google_test.go)), [ADR 0008](adr/0008-google-sign-in.md) |
| Delegated service auth and auto-refresh | Web: **Services** page, Connect | `TestCallbackStoresTokensAndRedirectsToWebClient` ([handlers_test.go](../server/internal/oauth/handlers_test.go)), `TestRefreshDueRefreshesOnlyTokensExpiringSoon` ([tokens_test.go](../server/internal/oauth/tokens_test.go)) |
| Service discovery (`/about.json`) | http://localhost:8080/about.json | `TestAbout`, `TestAboutListsNewNode` ([about_test.go](../server/internal/api/about_test.go)) |
| Schema-driven workflow builder | Web: the workflow builder | [web/src/features/builder](../web/src/features/builder); forms come from each node's `InputSchema` |
| Conditional logic | Builder: a condition step with true and false branches | `TestEvaluate` ([conditions_test.go](../server/internal/engine/conditions_test.go)), `TestEngineRoutesBothBranches`, `TestEngineRoutesNestedConditions` ([engine_test.go](../server/internal/engine/engine_test.go)) |
| Typed key-path data mapping | Builder: **Insert {{ node.key }}** menu | `TestResolve` ([resolve_test.go](../server/internal/engine/resolve_test.go)), `TestValidateWorkflowRejects` ([validate_test.go](../server/internal/node/validate_test.go)), `TestEngineFailsOnMissingRequiredKey`, `TestLongChainOfReactions` ([chain_test.go](../server/internal/api/chain_test.go)) |
| Autonomous hook engine | `docker compose logs scheduler`; runs appear with no client open | `TestOneLeaderAndTakeover`, `TestSameEventTwiceMakesOneRun` ([scheduler_test.go](../server/internal/scheduler/scheduler_test.go)), [ADR 0009](adr/0009-polling-triggers.md) |
| Service and action quota | `/about.json`; [ARCHITECTURE.md, section 4](ARCHITECTURE.md#4-nodes-and-connectors) | `TestRegisterBuildsTheCatalogue`, `TestOAuthServicesAreMarked` ([connectors_test.go](../server/internal/connectors/connectors_test.go)) |
| Execution history UI | Web: a workflow's **History**; Android: workflow detail, then a run | `TestRunHistoryUsesNodeKeys` ([workflows_test.go](../server/internal/api/workflows_test.go)); [web dashboard](../web/src/features/dashboard), [mobile history](../mobile/src/features/history) |
| Android client | http://localhost:8081/AREA.apk | [android.yml](../.github/workflows/android.yml) builds the APK; [mobile/src/features](../mobile/src/features) |
| OpenAPI 3.0 specification | http://localhost:8080/docs | `TestAPIMatchesOpenAPI` ([contract_test.go](../server/cmd/area/contract_test.go)), `TestOpenAPISpec` ([docs_test.go](../server/internal/api/docs_test.go)) |
| WCAG AA and EN/ES i18n | Language switcher in the web and Android clients | [ACCESSIBILITY.md](ACCESSIBILITY.md); translation tests for [web](../web/src/test/spanish.test.tsx) and [Android](../mobile/src/spanish.test.tsx) |
| Docker Compose, CI and deployment | `docker compose up --build`; Actions tab | [ci.yml](../.github/workflows/ci.yml); releases and staging deployment: [RELEASE.md](RELEASE.md) |

## Demos

| Demo | Where |
|---|---|
| MVP: a bug report reaches Discord and e-mail | [README](../README.md#mvp-demo-a-bug-report-reaches-discord-and-e-mail) |
| Four chained REActions over three services with a condition | [README](../README.md#multi-step-demo-follow-up-of-a-failed-ci-run), `scripts/demo-chain.sh` |
| The team's own workflows (dogfooding) | [DOGFOODING.md](DOGFOODING.md), `scripts/dogfood.sh` |
