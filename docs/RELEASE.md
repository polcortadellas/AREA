# Releases and deployment (SYS-RELEASE)

```
push to main ─► images tagged with the commit ─► GHCR
push a tag   ─► same images, tagged vX.Y.Z ─► GitHub release (APK, changelog) ─► staging ─► check ─► keep, or roll back
```

| File | Role |
|---|---|
| [`release.yml`](../.github/workflows/release.yml) | Images, APK, release |
| [`deploy.yml`](../.github/workflows/deploy.yml) | Asks staging to run a release. Also started by hand |
| [`deploy/webhook.py`](../deploy/webhook.py) | On the host: checks the signature and starts the script |
| [`deploy/deploy.sh`](../deploy/deploy.sh) | On the host: pull, start, check, roll back |
| [`compose.release.yaml`](../compose.release.yaml) | Runs published images instead of building |

## Release

From an up-to-date `main`:

```bash
git tag v1.0.0 && git push origin v1.0.0
```

- `vX.Y.Z` must be on `main`. `vX.Y.Z-rcN` may come from any branch and is published as a prerelease.
- The images are built once per commit. The tag only gives a new name to the image that `main` published.
- Pull one by its commit or its tag: `docker pull ghcr.io/polcortadellas/area-server:v1.0.0`.
- `GET /version` answers the version and commit that are running. Compare them with the release page.

## Redeploy an earlier release

GitHub > Actions > **Deploy to staging** > Run workflow > the version. Or:

```bash
gh workflow run deploy.yml -f version=v1.0.0
```

It needs write access to the repository. `v0.1.0` is older than this process and has no images.

## Check and rollback

After starting a release, the host checks for at least a minute that:

1. `GET /ping` answers.
2. `GET /version` answers the version that was asked for.
3. The web client is served.

If any of them fails, or an image cannot be pulled, the host starts the previous release again and checks it. The job in GitHub ends in red and says so. `/healthz` is not used.

**The database is not rolled back.** The previous release starts on the newer schema, so a migration may only add things: never rename or drop a column that the previous release reads.

### Provoke a rollback

Tag a release candidate that cannot start, on a branch that is never merged:

1. Create a branch and set `ENTRYPOINT ["/missing"]` in `server/Dockerfile`.
2. Commit, tag it `v1.0.1-rc1` and push the tag.
3. The deployment ends in red, and `/version` still answers the previous release.

`make test-deploy` does the same on your machine with a local registry, and runs in CI.

## Set up (once)

### Host

It needs Docker Compose 2.24 or later, Git, curl, Python 3, a user `area` in the `docker` group and an HTTPS proxy.

```bash
sudo mkdir -p /opt/area /opt/area-deploy && sudo chown area: /opt/area
sudo -u area git clone https://github.com/polcortadellas/AREA.git /opt/area
cd /opt/area && sudo -u area make env
sudo cp deploy/deploy.sh deploy/webhook.py /opt/area-deploy/
sudo cp deploy/area-deploy.service /etc/systemd/system/
printf 'AREA_DIR=/opt/area\nDEPLOY_HMAC_KEY=%s\n' "$(openssl rand -hex 32)" | sudo tee /etc/area-deploy.env >/dev/null
sudo chmod 600 /etc/area-deploy.env
sudo systemctl enable --now area-deploy
```

Then set `PUBLIC_API_URL`, `PUBLIC_WEB_URL`, `CORS_ORIGINS` and the OAuth keys in `/opt/area/.env`.

The two scripts live outside the clone because `deploy.sh` checks out another version while it runs. Copy them again when they change.

Point the HTTPS proxy to three local ports: the API (8080), the web client (8081) and the webhook (9000). Keep Mailpit (8025) closed to the Internet: it shows every confirmation e-mail.

### GitHub

Settings > Secrets and variables > Actions:

| Secret | Value |
|---|---|
| `STAGING_API_URL` | Public URL of the API, the same as `PUBLIC_API_URL` on the host. It is built into the web image, so set it **before** the first push to `main` |
| `DEPLOY_WEBHOOK_URL` | Public HTTPS URL of the webhook |
| `DEPLOY_HMAC_KEY` | The key in `/etc/area-deploy.env` |

After the first run, make the packages `area-server` and `area-web` public (profile > Packages > Package settings > Change visibility). Until then the host cannot pull them.

## Security

- Each request is signed with HMAC-SHA256 over its timestamp and body. Requests older than 5 minutes, already used, or with anything but a version tag are refused.
- The host runs one fixed script, and the version is its only argument.
- The host address is only in GitHub secrets.
- The APK is signed with the debug key that is in the repository. It installs, but it does not prove who built it.
