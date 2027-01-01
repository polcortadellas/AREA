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

**Real, again.** On 30 December 2026 at 21:02 UTC a HIGH advisory was published for `js-yaml` ([GHSA-2xrw-5p2q-h55j](https://github.com/advisories/GHSA-2xrw-5p2q-h55j), denial of service), and minutes later two for `ws`. At 22:40 `npm audit (web)` failed on #219, which changes no dependency ([failing job](https://github.com/polcortadellas/AREA/actions/runs/52854948018/job/163621702505)):

```text
js-yaml  4.0.0 - 4.3.2
Severity: high
js-yaml: Uncontrolled Resource Consumption
3 vulnerabilities (1 moderate, 2 high)
```

It blocked every pull request. We opened #220, and #221 fixed it, merged on 1 January 2027:

- **Web:** `orval`, which generates the API client, asks for exactly `js-yaml` 4.3.2, so an `overrides` entry forces 4.3.3. It can go once `orval` uses a patched version.
- **Mobile:** `js-yaml` and `ws` were updated in the lockfile, inside the ranges already allowed.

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
3. Dependabot alerts, on since 25 December 2026, list it in the Security tab. They only warn: Dependabot opens no pull requests here.
4. Whoever sees it opens an issue labelled `security` with the advisory ID.

**Unblocking a pull request.** The security jobs are required on `dev`, so a vulnerability published outside the repository can block every pull request, even one that changes no dependency. Admins do not use their bypass for this: it would merge without a reason, an expiry date or a record. Instead:

1. Open an issue labelled `security` with the advisory ID.
2. Fix it if a fixed version exists: update the package, or force the version with `overrides` in `package.json`, as #194 did for `domutils` and #221 for `js-yaml`.
3. If there is no fix, accept the finding in the scanner's configuration, for that advisory only, with a reason, a compensating measure and an expiry date of 30 days at most. Never lower the threshold or remove the job.
4. Add the row to the table below in the same pull request. Another member reviews it like any other change.
5. Once it is merged into `dev`, press "Update branch" on the blocked pull requests. Re-running the old job is not enough: it tests the old merge.

After the expiry date the job fails again, so the finding is reviewed and not forgotten.

How each scanner accepts one finding:

- **Trivy:** an entry in `.trivyignore.yaml` at the repository root. The first time, the scan in `security.yml` also needs `-v "$PWD/.trivyignore.yaml:/.trivyignore.yaml:ro"` before the image name and `--ignorefile /.trivyignore.yaml` after `image`.
- **npm:** `npm audit` cannot skip one advisory. In `security.yml`, replace it for the affected client with `npx --yes audit-ci@7.1.2 --config audit-ci.json`, which has the same threshold and an allowlist with expiry dates. Go back to `npm audit` when the list is empty.
- **govulncheck:** it has no ignore list. Upgrade the module or Go itself, or remove the call to the vulnerable code.

**Example (invented, not a current finding).** Trivy reports CVE-2027-00000, HIGH, in `libexample` of the web image, and Alpine has no fixed package yet. nginx never loads that library. `.trivyignore.yaml`:

```yaml
vulnerabilities:
  - id: CVE-2027-00000
    statement: "libexample is in the base image but nginx never loads it. No fixed Alpine package yet. Issue #000."
    expired_at: 2027-01-31
```

The same for an npm advisory, in `web/audit-ci.json`:

```json
{
  "high": true,
  "allowlist": [
    {
      "GHSA-xxxx-xxxx-xxxx": {
        "active": true,
        "notes": "Build tool only, never sent to the browser. No fixed version yet. Issue #000.",
        "expiry": "31 January 2027"
      }
    }
  ]
}
```

Its row in the table would be: CVE-2027-00000 | `libexample`, web image | not loaded by nginx, no fix yet | the container runs as the unprivileged `nginx` user | 31 January 2027.

Accepted now:

| Advisory | Component | Why it is accepted | Compensating measure | Review by |
|---|---|---|---|---|
| none | | | | |

## Verification

Run on 1 January 2027, with the dependencies of `dev` at `7d4dd4e`. `make audit` runs the first three scans:

| Scan | Result |
|---|---|
| govulncheck, Go 1.27.5 as in CI and the image | No vulnerabilities |
| npm audit, web | 2 moderate, 0 high, 0 critical |
| npm audit, mobile | 6 moderate, 0 high, 0 critical |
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

The current report is the latest run of the [Security workflow](https://github.com/polcortadellas/AREA/actions/workflows/security.yml). The last Monday scan passed on [28 December](https://github.com/polcortadellas/AREA/actions/runs/52329183942).

**Most severe open finding:** `minimatch` 11.0.12, moderate, CVSS 5.9, the highest score of the open ones. Three advisories published on 30 and 31 December ([GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr), [GHSA-69rp-mmxg-f33g](https://github.com/advisories/GHSA-69rp-mmxg-f33g), [GHSA-x3pc-7mcg-p4r2](https://github.com/advisories/GHSA-x3pc-7mcg-p4r2)) let a crafted file pattern use up the CPU or the memory.

- **Where it is:** in both clients, through `typescript-eslint`, with its dependency `@isaacs/nonrecursive-glob-match`. Those are the 2 findings of web and 2 of the 6 of mobile.
- **Why it does not reach users:** it is a linter dependency. It runs on our machines and in CI, with the patterns of our own configuration, and it is not in the web image or the APK.
- **Fix:** 11.0.25 or newer, inside the range already allowed, with `npm audit fix`. It is below the threshold, so it blocks nothing, and it is still to be done.

The other 4 of mobile are `css-what` (CVSS 5.3: GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff) and the packages that bring it: `css-select`, `react-native-svg` and `lucide-react-native`. They concern unusual CSS selectors, and the app only draws its own icons with this library, never an SVG from a user. `css-what` 8.1.0 fixes them, but `react-native-svg` does not accept it yet.

## Limits

- The scans only know published vulnerabilities. They do not detect a malicious package without an advisory.
- **On `main` the five dependency checks are not required yet.** They are on `dev`, and `Secret scan` is on both. `security.yml` is not on `main`, so a hotfix branched from it would wait for them forever. They are added after the final merge of `dev` into `main` (#187).
- Repository admins can technically bypass the required checks on a pull request. The rule above is a team agreement, not a technical block.
- An old build can be vulnerable while CI is green. On 25 December, a web image built on a machine with an old Docker cache had 6 HIGH findings in Alpine packages, and the same commit built from scratch had none. Deploy with `--pull --no-cache`.
- govulncheck uses the Go version of the machine it runs on. With Go 1.27.4 it reported 4 vulnerabilities in the standard library that 1.27.5 fixes.
- The Android builder image is not scanned, because it is never deployed. Neither are the Gradle dependencies of the APK. `npm audit (mobile)` covers its JavaScript.
