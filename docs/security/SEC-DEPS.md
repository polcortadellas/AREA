# SEC-DEPS: dependency vulnerability gates

Owner: Edu, with Achille (#59). The full evidence note comes with F-18 (#67).

## What runs

| Tool | Scans | CI job (`.github/workflows/security.yml`) | Locally |
|---|---|---|---|
| govulncheck v1.10.0 | Go modules of `server/`, only code the server calls | `govulncheck (server)` | `make audit` |
| npm audit | `web/` and `mobile/` from the committed `package-lock.json`, dev dependencies included | `npm audit (web)`, `npm audit (mobile)` | `make audit` |
| Trivy 0.76.2 | The `server` and `web` images: OS packages, the Go binary, embedded secrets | `Trivy (server image)`, `Trivy (web image)` | See below |

Trivy locally, after `docker build -t area-web -f web/Dockerfile .`:

```sh
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy:0.76.2 image --severity HIGH,CRITICAL area-web
```

The Android builder image is not scanned: it is never deployed, and the APK's JavaScript dependencies are covered by `npm audit (mobile)`.

## Threshold

- **npm audit and Trivy:** a HIGH or CRITICAL finding fails the job and blocks the pull request. MODERATE and LOW findings are listed in the job's output but do not block.
- **govulncheck:** the Go vulnerability database has no severity levels, so any known vulnerability in code the server calls fails the job.

## When it runs

- On every pull request and every push to `main`.
- Every Monday at 06:00 UTC, so a vulnerability published after our last change still turns the job red.
- By hand, from the Actions tab (`workflow_dispatch`).

GitHub runs scheduled workflows from the default branch, so the weekly run starts once this workflow is on `main`.

## How a new vulnerability reaches us

1. The weekly run fails. GitHub e-mails the person who last changed the `schedule` line of the workflow, and the red run shows on the Actions tab.
2. Dependabot alerts, once a repository admin turns them on (Settings → Code security → Dependabot alerts). They are not on yet.
3. Whoever sees it opens an issue with the advisory ID, labelled `security`.

## Current state (9 December 2026)

| Scan | Result |
|---|---|
| govulncheck | No vulnerabilities |
| npm audit, web | No vulnerabilities |
| npm audit, mobile | 20 moderate, 0 high, 0 critical |
| Trivy, server image | 0 high or critical |
| Trivy, web image | 0 high or critical |

Fixed in #59:

- `cross-spawn` 7.0.6 (critical, GHSA-ghv9-86vm-4v8m and others), pulled in by ESLint and the React Native CLI in both clients: lockfiles updated to 7.1.2 with `npm audit fix`.
- The web image was based on `nginxinc/nginx-unprivileged:1.28-alpine`, last rebuilt in February, with 9 critical and 96 high findings. It is now based on the official `nginx:1.30-alpine`, runs `apk upgrade` at build time and keeps running as the unprivileged `nginx` user.

**Most severe open finding:** the 20 moderate findings in `mobile` all come from one advisory, GHSA-c6wh-w8c3-cv3g in `glob`. It is a development dependency of ESLint and the React Native tooling and is not part of the app. The fix needs major upgrades of that tooling, so it stays open, below the threshold, and is reviewed with the next tooling upgrade.

## Accepting a finding

A finding at or above the threshold is fixed, never ignored silently. When no fix exists yet:

- **npm:** if a fixed version of a transitive package exists, force it with `overrides` in `package.json`. Otherwise the job stays red until the team accepts the finding in the table below.
- **Trivy:** add the CVE to a `.trivyignore.yaml` at the repository root with a `statement` (the reason) and an `expired_at` date, and pass `--ignorefile .trivyignore.yaml` in the workflow.
- **govulncheck:** there is no ignore list; upgrade the module, or remove the call to the vulnerable code.

Every accepted finding gets a row here:

| Advisory | Component | Why it is accepted | Compensating measure | Review by |
|---|---|---|---|---|
| none | | | | |

## Log check

`make check-logs` (script: `scripts/check-logs.sh`) reads `docker compose logs` after a full demo run and fails if it finds:

- a JWT, a Bearer token, a GitHub token (`ghp_`, `gho_`, `github_pat_`…) or a Google token (`ya29.`, `1//`);
- a Discord webhook URL;
- a password inside a connection URL (`scheme://user:password@`);
- the value of any `*SECRET*`, `*PASSWORD*`, `*TOKEN*` or `*KEY*` variable from `.env`.

It prints only the pattern's name and the service it appeared in, never the matching text. It can also check a saved log file: `scripts/check-logs.sh path/to/logs.txt`.

## Showing the gate fails

On a throwaway branch, add a known-vulnerable package to the web client:

```sh
cd web && npm install lodash@4.17.20 --save-exact
```

`npm audit (web)` fails on GHSA-35jh-r3h4-6jhm (high): [failing run from draft PR #150](https://github.com/polcortadellas/AREA/actions/runs/48399046461/job/148643352599).
