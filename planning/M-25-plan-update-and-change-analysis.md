# M-25: updated plan, change analysis and catalogue lock

MVP | State on 2026-11-29 | MVP delivery: 2026-12-01

## Summary

Today a user can register and verify their email, link GitHub, and build a workflow in the web client with a GitHub trigger, a condition and Discord reactions. The scheduler and workers run it through the outbox and Redis Streams, and the run shows up in the history; the Android APK is downloadable from the web client. Since Milestone 1 we made four main changes: triggers poll instead of receiving webhooks, because there is no public URL in development; a workflow is a tree rather than a general DAG, because no requirement needs joins; retries, token encryption and Google sign-in moved to the final track, so that the MVP could run end to end first; and we added a login and a workflow list to Android after finding that no issue covered them. We keep the catalogue selection unchanged and lock it at this milestone (section 3).

The subject says a milestone "is evidence of progress, not a contract forbidding change", provided each change, its reason and its consequences are documented. This document does that against the Milestone 1 plan (`planning/project-wbs.md`, `docs/FEATURES.md`, `docs/ARCHITECTURE-v1.md`). The architecture as built is in [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) (v2). A ✓ means the work is merged into `dev`; anything else is marked "In progress" with its issue.

## 1. Change analysis

Each change gives the evidence that caused it, its cost, and its consequence on the plan.

### 1.1 Architecture

We kept the Milestone 1 architecture (modular monolith, outbox, Redis Streams) and simplified only what the MVP did not need or could not use.

| Change | Evidence | Cost of the decision | Consequence |
|---|---|---|---|
| Triggers poll only; no webhook receiver | No public URL in development, so GitHub cannot deliver webhooks to a local stack. Polling with a stored cursor and `UNIQUE (workflow_id, external_event_id)` produces the same runs | Up to one poll interval (30 s) of delay; more API calls | `HandleWebhook` stays in the interface for later. "Webhook signature verification" (P3) is dropped while there is no receiver |
| A workflow is a tree, not a general DAG | Every required workflow (1 trigger, ≤ 1 condition, ≥ 4 reactions) is a tree. Joins add semantics (wait for both branches?) that no requirement uses | None for the requirements | Validation rejects a node with two parents with a clear 422 |
| Credentials flow through one function (`registry.CredentialsFor`) | The scheduler and the engine both needed tokens, and duplicating the lookup would have diverged | A small refactor in #94 | One place to change when tokens are encrypted (F-03). A workflow without its link is skipped and logged once |
| Tokens stored behind `sealToken`/`openToken`, not yet encrypted | Linking was needed first by the connectors; encryption is its own catalogue feature (SEC-CRYPTO) | Tokens are readable in the database until F-03 | F-03 (#49, Dec 3–5) only changes those two functions. Its "before" dump must be taken before it merges |
| No retries yet: the first failure is final | Retries are only safe with idempotency keys and a DLQ, which are the same feature (ENG-RETRY) | A transient error fails the run in the MVP | F-04/F-05/F-06 (#51–#53, Dec 2–10) deliver them together. `attempt`, `idempotency_key` and the `DEAD` status are already in the schema |
| `GET /ping` instead of `/healthz` for the MVP | The mobile client only needed to recognise an AREA server | No dependency report in the MVP | `/healthz` (#50) moved forward to Dec 1–2. Worker liveness can come from `XINFO CONSUMERS` instead of a new heartbeat |

### 1.2 Authentication and clients

We chose the simplest sign-in that runs the MVP on both clients, and deferred Google sign-in without cutting it.

| Change | Evidence | Cost | Consequence |
|---|---|---|---|
| Google OIDC sign-in deferred, not cut | Local accounts with email verification were enough to run the MVP; linking Google as a service came first. The subject requires OIDC sign-in for the final (p. 3) | No "Sign in with Google" in the MVP | F-02a/b/c (#46–#48) keep their final-track dates (Dec 2–13) and stay in the final scope |
| Session: HttpOnly cookie + CSRF header on the web, Bearer on mobile | A cookie keeps the token out of reach of scripts in the browser; an app has no cookie jar | Two transports to test | Same login endpoint for both clients; no backend change for mobile |
| `JWT_TTL` 12 h in `.env.example` | Testing found the web session ends after 1 h without warning, losing the builder draft | A stolen token lives longer (mitigated by HttpOnly, SameSite) | ✓ (#99). Sliding renewal is recorded as future work (section 5) |
| Gap found: no issue covered local login on Android | F-01 lists workflows on mobile, which needs an authenticated user; the only mobile login issue (F-02c) is Google. The app could only reach `/ping`, while the subject asks it to list, enable/disable and monitor workflows | Two new MVP issues for Keigan this weekend | ✓ #117 (#122): login, Keystore token, Bearer, logout on 401. #118, read-only list: can start, since #117 was merged before Sun 30 12:00. The list was removed from F-01 (#45) unless #118 does not start |
| Builder save-once bug fixed | Testing: a second save on a new workflow created a duplicate | ~3 lines and a test | ✓ (#97, #100) |
| Unlinked-service warning | Testing: a GitHub workflow without the link was silently skipped by the scheduler; the user saw nothing | Small web change | ✓ (#102, #119) |

### 1.3 Services and connectors

We keep the target of `docs/FEATURES.md` §1 (5 services, 13 Actions + REActions); the changes below are about how we get there.

| Change | Evidence | Cost | Consequence |
|---|---|---|---|
| Timer service added (M-29, #101) | An internal trigger with no OAuth and no third party makes a demo that cannot fail because of an external API, and enables digest workflows | 1 day | ✓ (#124). Not counted toward the service quota until the evaluator answers the per-service question (3.3), since it only has a trigger. F-21 daily summary (#112) builds on it |
| Email service added (`email.send`, M-32, #104) | The MVP demo needs two reactions, and the SMTP sender already existed for email verification | 1–2 days | ✓ (#132). Free recipient for the MVP, limited before a real SMTP server is used (F-22, #113) |
| `contains` condition operator and `labels` output (M-31, #103) | The plan listed `contains`, but it was missing; the demo filters issues by label | 1–2 days | ✓ (#125). Section 4 of ARCHITECTURE is updated with it |
| GitHub components expanded (F-07a split into #54 New PR, #108 assigned/review requested/merged, #109 CI failed, #110 Create Issue with loop protection) | The team wants to use AREA on its own repository (F-20 dogfooding, #111). "Create Issue" on the watched repo would loop forever | More GitHub work for Edu Dec 1–4 | Create Issue only ships with save-time loop protection (422 when the reaction targets the watched repo) |
| Conditions extended (F-23, #127): a condition can follow reactions and nest, with new `contains_all` and `contains_any` operators | Testing the demo: the builder put the condition right after the trigger, so it could compare only trigger outputs, and one comparison cannot say "bug and urgent" | Server: the one-condition limit removed, with tests; web: the builder edits a tree | ✓ (#128). Widens the "≤ 1 if/else" of `docs/FEATURES.md`, which stays met |
| Gmail first in F-07b (#55) | Gmail needs the `gmail.readonly` scope, which forces users to link Google again | Users relink once | Done-when reordered |

### 1.4 Catalogue work moved forward

We moved the cheapest catalogue work earlier, so that the MVP shows more than one third of the points and the final track starts with less.

| Change | Evidence | Consequence |
|---|---|---|
| HOWTOCONTRIBUTE.md + add-a-node rehearsal (#65, ENG-EXT) moved from Dec 21–22 to the MVP | Makes ENG-EXT demonstrable for the 1/3 rule | ✓ (#123). 6 points demonstrable |
| Gitleaks split from F-09 into its own MVP issue (#115, SYS-SECRETS) | Gives SYS-SECRETS observable progress; owner changes from Achille to Pol to balance the weekend | ✓ (#121). F-09 (#59) is now dependency scanning only |
| SEC-DEPS (#59) moved to Dec 1–3, after the lockfiles (#106) | `npm audit` needs committed lockfiles to be reproducible | Adds a weekly scheduled scan (criterion 5) |
| SYS-HEALTH (#50) moved from Dec 11–12 to Dec 1–2 | Free slot before F-04 | — |
| ARCHITECTURE v2 (#107) | The v1 plan and the code diverged on points above | ✓. v1 kept unchanged for comparison |
| Mobile F-01 (#45) delivered on Nov 30 instead of Dec 2–4 | Keigan had room once mobile login (#117) and the read-only list (#118) were merged | ✓ (#133). Keigan's Dec 1–7 load drops to #47 |

### 1.5 Ownership

We moved work to whoever had room this weekend.

- **#42 (integration tests and rehearsal):** Pol only.
- **#115 (Gitleaks):** Pol, instead of Achille, whose weekend was already full (see 2.1).
- **#117, #118 (mobile):** Keigan.
- **#65 (HOWTOCONTRIBUTE):** Pol, instead of Edu, who had no pull request open for #103 or #65 on Nov 29.

## 2. Updated plan

Dates are the board's "Start date" and "Target date" (GitHub Project "AREA").

### 2.1 MVP weekend (Nov 28 – Dec 1)

| Issue | Owner | Dates | State |
|---|---|---|---|
| #98 M-28 APK served by the web client | Achille | Nov 28 | ✓ (#99, #116) |
| #102 M-30 Unlinked-service warning | Keigan | Nov 29 | ✓ (#119) |
| #107 M-35 ARCHITECTURE v2 | Pol | Nov 29–30 | ✓ (#114) |
| #54 F-07a New PR opened | Edu | Nov 28–29 | ✓ (#131) |
| #101 M-29 Timer | Achille | Nov 29 | ✓ (#124) |
| #106 M-34 Lockfiles + `npm ci` | Achille | Nov 29 | ✓ (#120) |
| #103 M-31 `labels` + `contains` | Edu | Nov 29–30 | ✓ (#125) |
| #104 M-32 Email reaction | Achille | Nov 29–30 | ✓ (#132) |
| #65 F-16 HOWTOCONTRIBUTE + rehearsal | Pol | Nov 29–30 | ✓ (#123) |
| #115 M-36 Gitleaks | Pol | Nov 29–30 | ✓ (#121) |
| #117 M-37 Mobile login | Keigan | Nov 29–30 (merged by Sun 12:00) | ✓ (#122) |
| #42 M-24 Integration tests + rehearsal | Pol | Nov 29–30 | In progress (#42) |
| #43 M-25 This document | Pol | Nov 29–30 | ✓ (#129) |
| #105 M-33 Demo workflow | Pol | Nov 30 | In progress (#105; #103 and #104 are merged) |
| #118 M-38 Mobile read-only list (conditional) | Keigan | Nov 30 | ✓ (#130) |

### 2.2 First final week (Dec 1–7)

Priority order, applied when something slips:

1. Whatever of the MVP weekend is not merged by Dec 1, demo path first (#103, #104, #105).
2. The cheap catalogue points that bring us to 9 ≥ 8: #115 SYS-SECRETS, #50 SYS-HEALTH, #59 SEC-DEPS (after #106).
3. What we still owe for the final: #46 OIDC backend, then #47 OIDC web. Mobile F-01 (#45) is already merged (#133).
4. #49 SEC-CRYPTO (before backups) and #51 retries.
5. Service expansion: #108–#111, #55, #113.

Load per person, in board days (issues overlap, so a total above 7 means parallel work):

| Member | Issues Dec 1–7 | Board days | Notes |
|---|---|---|---|
| Edu | #108 (1–2), #59 with Achille (1–3), #109 (2–3), #110 (3), #111 (4), #55 (4–6) | 12 | Highest load |
| Achille | #59 with Edu (1–3), #46 (2–4), #49 (3–5), #113 (5) | 10 | |
| Pol | #50 (1–2), #51 (2–4), #52 (5–8) | 9 | Plus #42 and #105 if they slip |
| Keigan | #47 (5–6) | 2 | #45 merged early (#133); has room: proposed to take #111 or Edu's half of #59 |

### 2.3 Rest of the final track (Dec 8 – Jan 3)

| Week | Work |
|---|---|
| Dec 8–14 | #52 DLQ (Pol, to Dec 8), #53 DLQ view (Pol), #48 OIDC mobile (Achille), #56 Spotify (Edu), #60 backups (Keigan), #57 OpenWeather (Edu), #112 daily summary (Achille), #58 GitLab contingency (Edu) |
| Dec 15–21 | #61 CD (Achille), #62 EN/ES coverage (Keigan), #63 WCAG audit (Keigan), #64 F-15 ≥ 4 reactions demo (Edu, Pol) |
| Dec 22 – Jan 3 | #66 final documentation (all), #67 security evidence notes (Achille), #68 post-mortem, clean-clone rehearsal, backup video, defense deck (all) |

### 2.4 Risks

| Risk | Mitigation |
|---|---|
| Final-track load: 11 of the 15 points still have criteria to complete, plus Google OIDC on three clients, the mobile client (F-01) and four more services | Cheap features first: SYS-SECRETS, SYS-HEALTH and SEC-DEPS bring us to 9 ≥ 8 points around Dec 7, so the quota is safe before the 2-point features start |
| Most MVP weekend issues had no pull request on Nov 29 (list in 2.1) | Priority 1 in 2.2: the demo path first; anything not merged by Dec 1 is shown as in progress at the review |
| Edu carries the most work in Dec 1–7 (12 board days) and GitHub, Gmail, Spotify, OpenWeather and GitLab overall | GitHub work is split into small issues; Keigan takes #111 or half of #59; GitLab stays a contingency only |
| #44 F-12 OpenAPI conformance in CI was past its dates (Nov 25–28) | Resolved: the contract test (#126) checks every response and route against `openapi.yaml` in CI |
| The email reaction (#104) had no pull request on Nov 30 morning, and the demo (#105) needs a second reaction | Resolved: merged the same day (#132). The fallback, `github.create_comment` as the second reaction, was not needed |
| Holidays Dec 22 – Jan 3 overlap the last two weeks before the defense | Feature work ends Dec 21; that window holds only documentation, rehearsal and the defense deck. Each member states their availability before Dec 15 |
| Accessibility and i18n are only partly checked | Web: 9 page tests run axe-core (WCAG 2.0 A/AA, 2.1 AA), but colour contrast is skipped because jsdom computes no styles. Mobile: a test enforces identical EN/ES keys with no empty strings, but there is no Accessibility Scanner pass yet. Neither client has a lint rule against hard-coded strings. #62 and #63 close these in Dec 15–21 |
| A fresh clone fails if an older `area_postgres-data` volume exists (found in the #42 rehearsal: `compose.yaml` fixes `name: area`, so every clone shares the volume and `make env` generates a new password) | Document `docker compose down -v` before a clean-clone run in the README |
| Achille's weekend is full | Gitleaks moved to Pol; #59 can be taken by Achille alone on Dec 1 if Edu is late |
| Gitleaks finds a historical secret | Revoke it and document it in the allowlist before enabling the job |
| The Keystore library is native: APK rebuild is slow | Keigan starts the build early on Saturday |
| The `email.send` free recipient is a spam relay on a real SMTP server | Only Mailpit is used until #113 |

## 3. Catalogue

### 3.1 Selection (unchanged): 9 features, 15 points

| Feature | Pts | Owner | Progress at the MVP |
|---|---|---|---|
| ENG-ASYNC | 3 | Pol | ✓ Demonstrable: stop the worker, queue runs, restart, no loss and no duplicate; timeouts documented in ARCHITECTURE §7 |
| ENG-ADR | 1 | Edu + all | ✓ Demonstrable: 5 dated ADRs with status, alternatives and consequences |
| ENG-EXT | 2 | Edu | Typed interfaces, start-up registry, `/about.json` without a second catalogue ✓; guide ✓ (#123); live add-a-node rehearsal before the review |
| SYS-SECRETS | 1 | Achille (Gitleaks: Pol) | Complete `.env.example`, secrets through the environment ✓; Gitleaks in CI ✓ (#121) |
| SYS-HEALTH | 1 | Pol | Dec 1–2 (#50) |
| SEC-DEPS | 1 | Edu | Dec 1–3 (#59) |
| ENG-RETRY | 2 | Pol | Dec 2–10 (#51–#53); schema already has attempts, idempotency keys, `DEAD` |
| SEC-CRYPTO | 2 | Achille | Dec 3–5 (#49); single conversion point ready |
| SYS-BACKUP | 2 | Keigan | Dec 11–13 (#60) |

### 3.2 The one-third rule

The MVP requires observable progress on at least 5 of the 15 points. ENG-ASYNC (3) and ENG-ADR (1) are on `dev`, which gives 4; ENG-EXT (2) brings it to **6 demonstrable points** with the guide (#123), and SYS-SECRETS has Gitleaks in CI (#121). For the final, every criterion of a feature must be observable for it to count. 8 points is the minimum quota; SYS-SECRETS, SYS-HEALTH and SEC-DEPS bring us to 9 around Dec 7, and the full selection keeps a 7-point margin above the quota.

### 3.3 Lock decision

**We keep the selection unchanged and lock it at this milestone.** Reasons:

- There is no evidence yet that any feature is harder than estimated. The two that depend on others (SEC-CRYPTO before SYS-BACKUP's encrypted-backup criterion; ENG-RETRY needing idempotency and a DLQ together) are scheduled in that order.
- The margin above the 8-point quota covers the loss of one 2-point feature.
- Features considered and not added: AI features (they would add a model provider and evaluation work the team did not plan for), SYS-OBS (overlaps with the run history but needs a metrics stack and a dashboard).

To confirm with the team before the MVP review, and to ask the evaluator: does the "one Action and one REAction per service" reading apply? Discord has only REActions by design (see `docs/FEATURES.md` §1), and Timer has only a trigger. If it applies, Timer does not count toward the service quota and Telegram (section 5) becomes necessary rather than optional.

## 4. Contributions so far

| Member | MVP work merged |
|---|---|
| Achille | Monorepo and linters (M-01), Docker Compose (M-02), `.env.example` (M-04), local auth + email verification (M-08), OAuth2 linking and token refresh (M-14), web auth views (M-18), APK download from the web client (M-28) |
| Edu | CI (M-03), OpenAPI (M-05), `/about.json` (M-06), typed nodes (M-09), GitHub connector (M-15, #94), credentials flow for OAuth2 nodes, Discord connector (M-16), connected services view (M-19), ADRs (M-23) |
| Keigan | Web SPA setup (M-17), schema-driven builder (M-20), dashboard and run history (M-21), Android skeleton (M-22), builder save fix (M-27), unlinked-service warning (M-30), web image on Node 22 (#95) |
| Pol | Schema and migrations (M-07), workflow model and validation (M-10), outbox + Redis Streams + workers (M-11), executor (M-12), hook engine (M-13), workflow CRUD and runs API (M-26), ARCHITECTURE v2 (M-35), env fixes for `JWT_SECRET` and `JWT_TTL` and the `AREA.apk` name (#96, #99) |

## 5. Ideas and future work

Found while testing the MVP. Each one is either already in an issue, or recorded here as future work with its cost. Owners are proposals.

### 5.1 Already in an issue

| Idea | Issue |
|---|---|
| Duplicate workflow on second save | ✓ (#97) |
| Session expires after 1 h (option A: 12 h) | ✓ (#99) |
| Warn when a service is not linked | ✓ (#102) |
| Timer service | ✓ (#124) |
| Loop protection for "Create Issue" | #110 |
| Using AREA on our own repository | #105, #111, #112 |
| More GitHub and Gmail components | #54, #108–#110, #55 |

### 5.2 Recorded as future work

| # | Idea | What it solves | Cost | Priority |
|---|---|---|---|---|
| 1 | Workflow status with `last_error` | A workflow that stops polling (token revoked, repo missing) shows "Stopped: GitHub disconnected" in the dashboard | Migration, API field, badge | Should, final |
| 2 | "Listening since HH:MM" on activation | Explains that the first poll only stores the cursor | Field + text | Could, with 1 |
| 3 | "Test" button in the builder | Runs once without waiting for an event; `POST /workflows/{id}/trigger` exists | A button | Could |
| 4 | Structured logs with `workflow_id` and `run_id` | Follow a run from scheduler to worker with one grep | Review `slog` calls | Could |
| 5 | Show the branch not taken as "not run" | `run_steps` already stores `SKIPPED`; only the web view is missing | Web only | Could |
| 6 | Discord webhooks saved once in Services | The URL holds a token and is stored in `nodes.config`; stored apart, it falls under SEC-CRYPTO | Table, endpoints, select field | Should, final |
| 7 | Builder usability: split branches, collapsible steps, flow summary, readable names (EN/ES), readable reference dropdown | Workflows with ≥ 4 reactions (F-15) stay usable | All web, small each | Could, final (Keigan) |
| 8 | Sliding session renewal | Session ends only after inactivity | ~15 lines + test | Should, final |
| 9 | Change and reset password | A forgotten password locks the user out | Token type, 2–3 endpoints, 2 screens | Should, final |
| 10 | Resend the confirmation email | An expired link leaves the account stuck | 1 endpoint, 1 button | Should (cheap) |
| 11 | Delete the account | Cascades already exist; one query + clear the cookie | Small | Could |
| 12 | Email on repeated failures | At most one per workflow per hour, after idea 1 | Small | Could |
| 13 | Telegram (Action + REAction) | Hedge for the per-service rule; Spotify fallback instead of GitLab | Low–medium | Depends on the evaluator's answer (3.3) |
| 14 | Google Sheets "Append row", Google Calendar | Extra REActions for the F-15 demo | Low after F-07b | Could |
| 15 | MCP server (thin stdio client of the REST API) | Use AREA from an MCP client: list, pause, trigger workflows | ~300–400 lines, 2–3 days | Could, after the catalogue |

### 5.3 Decisions still open

- Who builds idea 1's web part: Keigan or the back-end owner.
- Which of ideas 9–12 enter the final plan.
- Whether the MCP server stays a Could Have or becomes a Won't Have.
- The evaluator's answer on the per-service rule (decides Timer's count and Telegram).

## Appendix: MVP checklist

| The subject asks for | Where it is shown | State |
|---|---|---|
| A reproducibly deployable product | `make env && make up` from a clean clone, `.env.example`; lockfiles and `npm ci` | ✓ compose, `.env.example`, lockfiles and `npm ci` (#120) |
| A workflow running end to end with a trigger, ≥ 2 reactions and one condition | Demo workflow: GitHub issue labelled `bug` → Discord + email, documented in the README | In progress (#105; #103 and #104 are merged) |
| A first technical documentation of the core architecture | `docs/ARCHITECTURE.md` v2, 5 ADRs, OpenAPI at `/docs` | ✓ (#107) |
| An updated plan and a written analysis of meaningful changes | This document | ✓ (#129) |
| Observable progress on ≥ 1/3 of the catalogue points (5 of 15) | Section 3.2 | ✓ 6 points on `dev` (#123) |
| Optionally, an updated catalogue selection (last chance) | Section 3.3 | Selection kept and locked |
| Tests cover important behaviours | Go unit and integration tests against real Postgres and Redis, web tests with Vitest | ✓ tests; In progress (#42) clean-clone rehearsal |
| Accessibility and i18n from the start | axe-core in 9 web page tests; EN/ES key parity test on mobile | ✓ first pass; gaps listed in 2.4 |
| Lint, tests and build on every contribution, failures visible | GitHub Actions CI on every PR (M-03) | ✓ |
| OpenAPI served and covering the MVP endpoints | `/openapi.yaml`, `/docs` | ✓, checked against the live API in CI (#126) |
| Every member explains their own contribution | Section 4 and the board | — |
