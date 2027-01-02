# SYS-SECRETS: no secret in the repository, the images or the logs

Owner: Achille (#67). Gitleaks was set up in #115, the log check in #59.

## Feature

- **Identifier:** SYS-SECRETS
- **Claim:** a secret committed by mistake turns CI red even if a later commit deletes it, and no secret can be read from the repository, the Docker images or the logs.

## Attack scenario

- **Attacker:** anyone who can read the repository, pull an image or read the container logs. No AREA account is needed.
- **Target:** the database and Redis passwords, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, the OAuth client secrets, the Discord bot token, the SMTP password and the tokens of the users.
- **Action:** search the Git history, the image configuration and the logs. A secret deleted in a later commit is still in the history.
- **Impact without the protection:** with `JWT_SECRET` the attacker signs a session for any user. With `TOKEN_ENCRYPTION_KEY` and a database dump they read every linked account's token.

## Reproduction

**A secret in the history.** In a throwaway clone, commit a made-up GitHub token, delete it in the next commit, then scan:

```sh
git clone . /tmp/area-leak && cd /tmp/area-leak
echo "GITHUB_TOKEN=ghp_$(openssl rand -hex 18)" > leaked.txt
git add leaked.txt && git commit -m "leak"
git rm leaked.txt && git commit -m "remove it"
make secrets
```

**A secret in the logs.** From the repository root, check a file with a made-up token in it:

```sh
echo "worker-1 | token gho_$(openssl rand -hex 18)" > /tmp/planted.txt
scripts/check-logs.sh /tmp/planted.txt
```

## Observed evidence

**History.** The file no longer exists, and the scan still finds the token (25 December 2026):

```text
RuleID:      github-pat
File:        leaked.txt
WRN leaks found: 1
make: *** [secrets] Error 1
```

The same test on GitHub, with a commit removed before the merge of #121: [failing `Secret scan` job](https://github.com/polcortadellas/AREA/actions/runs/46278690357/job/141395720975).

**Logs.** `LEAK: GitHub token in worker-1`, exit code 1.

**A real leak, found while writing this note.** After a sign-up, the web server's access log held the link of the confirmation e-mail:

```text
web-1 | … "GET /verify-email?token=<token> HTTP/1.1" 200 389 …
```

The token works once, for 24 hours, and confirming also logs the user in. The page only uses it when the user clicks, so until then anyone reading the log could have used it. `make check-logs` did not know this pattern and passed. Both were fixed with this note.

## Protection

| Where a secret could leak | What prevents or detects it | Where |
|---|---|---|
| Repository and history | Gitleaks v8.28.0 scans every commit on every pull request | job `Secret scan` in `.github/workflows/ci.yml`; `make secrets` locally |
| `.env` | Listed in `.gitignore` and `.dockerignore` | repository root |
| Images | They contain no secret. Compose passes secrets to the containers as environment variables | `compose.yaml` |
| Default passwords | `make env` replaces every `change-me` in `.env.example` with a random value | `Makefile` |
| Logs | Errors name the service, never the value. The web server logs neither query strings nor referers | `server/`, `web/nginx.conf` |
| Logs, as a check | `make check-logs` looks for JWTs, Bearer, GitHub, Google, Spotify and Notion tokens, Discord webhooks, confirmation links, passwords in URLs, every secret value in `.env` and fragments of the stored tokens. It prints the kind of secret and the service, never the text | `scripts/check-logs.sh` |

`.env.example` describes every variable. The secrets in it are empty or start with `change-me`.

**Gitleaks exceptions** (`.gitleaks.toml`). Without them, the scan reports two findings. Neither was ever a real secret, so there was nothing to revoke:

| Finding | Why it is allowed |
|---|---|
| `server/internal/auth/jwt_test.go` | Signing key made up for the tests. Go test files are excluded |
| `spikes/nestjs/server/README.md`, commit `d3529f9` | Example badge token from the NestJS template, in a deleted file |

**If a real secret is committed:** revoke it at the provider first, because deleting the commit does not make it safe. Then put the new value in `.env` and record the finding and the proof of revocation here.

## Verification

Run on 25 December 2026 on a fresh clone of `dev` (`73e4dd0`) with the log fix applied.

**1. History.**

```text
$ make secrets
INF 481 commits scanned.
INF no leaks found
```

**2. Fresh clone.** `make env` and `make up-front` start every service except the Android build. For this test only the host ports, the public URLs, the polling interval and a made-up GitHub client were changed in `.env`. The web client and the API answered 200.

**3. Images.** Only the names of the variables are printed, and none is a secret:

```text
$ docker image inspect area-server --format '{{range .Config.Env}}{{println .}}{{end}}' | cut -d= -f1
PATH
SSL_CERT_FILE
$ docker image inspect area-web --format '{{range .Config.Env}}{{println .}}{{end}}' | cut -d= -f1
PATH
NGINX_VERSION
PKG_RELEASE
DYNPKG_RELEASE
NJS_VERSION
NJS_RELEASE
ACME_VERSION
```

Trivy also looks for secrets inside both images and found none.

**4. Logs of a full run.** Sign-up, e-mail confirmation, login, a timer workflow that sent an e-mail, and the token tests of [SEC-CRYPTO](SEC-CRYPTO.md). With the old web server configuration and the new pattern, then with the fix:

```text
$ make check-logs
LEAK: E-mail confirmation link in web-1
make: *** [check-logs] Error 1
```

```text
$ make check-logs
No tokens or secrets found in 128 log lines.
```

The password and the JWT of the test account were also searched for by value: 0 lines.

## Limits

- Gitleaks finds a secret after it was pushed. The secret must be revoked, even if the pull request is never merged.
- Gitleaks and `check-logs` search for known patterns. A password in plain words can go unnoticed, and Go test files are not scanned.
- `check-logs` is run by hand after a demo, not in CI. It does not know the secrets of the users, such as their passwords.
- Anyone who controls the host can read the secrets, in `.env` or with `docker inspect`.
- `mobile/android/app/debug.keystore` is in the repository and also signs the release APK. We made it for AREA, but anyone can read it, with its password, so the signature does not prove that an APK comes from us. An app published on a store would need a private key.
