# SEC-DEPS: dependency vulnerability gates

Owner: Edu, with Achille (#59, #67).

## Feature

- **Identifier:** SEC-DEPS
- **Claim:** a dependency with a known HIGH or CRITICAL vulnerability turns the pull request red, in the server, both clients and the images we deploy. One published after the merge is found by the next pull request or weekly scan.

## Attack scenario

- **Attacker:** anyone who can reach AREA and knows a published vulnerability in a package we use. The advisory often explains how to exploit it.
- **Target:** the server, the browser or phone of the users, and the machines that build AREA.
- **Action:** a contribution adds a vulnerable package, or a vulnerability is published for a package we already have.
- **Impact without the protection:** the vulnerable code reaches users and nobody knows. It depends on the flaw: the `lodash` version used below allows command injection, the `domutils` one lets a document block the app.

## Reproduction

In a throwaway clone, add a version of `lodash` with a known vulnerability and run the CI command:

```sh
git clone . /tmp/area-deps && cd /tmp/area-deps/web
npm install lodash@4.17.20 --save-exact --package-lock-only
npm audit --audit-level=high
```

To see the CI job fail, push the same change to a throwaway branch and open a draft pull request.

## Observed evidence

**Provoked.** `npm audit` exits with code 1:

```text
lodash  <=4.17.23
Severity: high
Command Injection in lodash - https://github.com/advisories/GHSA-35jh-r3h4-6jhm
…
1 high severity vulnerability
```

The same change on GitHub, in draft PR #150: [failing `npm audit (web)` job](https://github.com/polcortadellas/AREA/actions/runs/48399046461/job/148643352599).

**Real.** On 23 December 2026, `npm audit (mobile)` failed on a pull request that did not touch the mobile client ([failing job](https://github.com/polcortadellas/AREA/actions/runs/51344237431/job/158623103076)). New advisories had been published for `domutils`, which we get through `react-native-svg`:

```text
domutils  <=4.0.2
Severity: high
5 vulnerabilities (3 moderate, 2 high)
```

`react-native-svg` had no fixed release. We opened #193, and #194 forced the patched `domutils` with an `overrides` entry. It was merged the same day.

## Protection

| Tool | Scans | CI job (`.github/workflows/security.yml`) |
|---|---|---|
| govulncheck v1.10.0 | Go modules and standard library, only code the server calls | `govulncheck (server)` |
| npm audit | `web/` and `mobile/` from the committed `package-lock.json`, development dependencies included | `npm audit (web)`, `npm audit (mobile)` |
| Trivy 0.76.2 | The `server` and `web` images: OS packages, the Go binary, embedded secrets | `Trivy (server image)`, `Trivy (web image)` |

**Threshold.** For npm audit and Trivy, a HIGH or CRITICAL finding fails the job; lower ones do not. The Go database has no severity levels, so for govulncheck any vulnerability in code the server calls fails the job.

**When it runs.** On every pull request, on every push to `main`, every Monday at 06:00 UTC on `dev` (our default branch), and by hand from the Actions tab.

**How a new vulnerability reaches us:**

1. The next pull request or the Monday scan fails. That is how `domutils` was found, one day after its advisories.
2. GitHub e-mails the author of the pull request, or for the Monday scan the person who last changed its schedule.
3. Whoever sees it opens an issue labelled `security` with the advisory ID.

**Accepting a finding.** A finding at or above the threshold is fixed or listed below, never ignored:

- **npm:** update the package, or force a fixed version with `overrides` in `package.json`.
- **Trivy:** add the CVE to a `.trivyignore.yaml` with a `statement` (the reason) and an `expired_at` date, and pass it with `--ignorefile`.
- **govulncheck:** it has no ignore list. Upgrade the module, or remove the call.

| Advisory | Component | Why it is accepted | Compensating measure | Review by |
|---|---|---|---|---|
| none | | | | |

## Verification

Run on 25 December 2026 on `dev` (`73e4dd0`). `make audit` runs the first three scans:

| Scan | Result |
|---|---|
| govulncheck, Go 1.27.5 as in CI and the image | No vulnerabilities |
| npm audit, web | 0 vulnerabilities |
| npm audit, mobile | 4 moderate, 0 high, 0 critical |
| Trivy, server image | 0 high or critical |
| Trivy, web image | 0 high or critical |

For Trivy, build the images from scratch first, as CI does:

```sh
docker compose build --pull --no-cache api web
for image in area-server area-web; do
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
    aquasec/trivy:0.76.2 image --severity HIGH,CRITICAL --exit-code 1 "$image"
done
```

The current report is the latest run of the [Security workflow](https://github.com/polcortadellas/AREA/actions/workflows/security.yml). The last Monday scan passed on [21 December](https://github.com/polcortadellas/AREA/actions/runs/50822371130).

**Most severe open finding:** three moderate advisories in `css-what` (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff), which npm counts as 4 findings along `react-native-svg` → `css-select` → `css-what`. They concern unusual CSS selectors. The app only draws its own icons with this library, never an SVG from a user. No fixed version exists yet.

## Limits

- The scans only know published vulnerabilities. They do not detect a malicious package without an advisory.
- **A red security job does not stop a merge by itself.** The checks GitHub requires on `dev` are Server, Web, Mobile and the two Docker builds. The security jobs are not on that list.
- Dependabot alerts are not confirmed as active, so an advisory published after the last pull request can wait until Monday.
- An old build can be vulnerable while CI is green. On 25 December, a web image built on a machine with an old Docker cache had 6 HIGH findings in Alpine packages, and the same commit built from scratch had none. Deploy with `--pull --no-cache`.
- govulncheck uses the Go version of the machine it runs on. With Go 1.27.4 it reported 4 vulnerabilities in the standard library that 1.27.5 fixes.
- The Android builder image is not scanned, because it is never deployed. Neither are the Gradle dependencies of the APK. `npm audit (mobile)` covers its JavaScript.
