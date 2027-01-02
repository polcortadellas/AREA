# Releases and deployment (SYS-RELEASE)

This diagram shows the way from a tag to staging, and what the host does when the check fails.

```mermaid
flowchart TD
    tag["git push of tag vX.Y.Z"] --> valid["Check the tag"]
    valid --> images["Images on GHCR,<br/>built once per commit"]
    valid --> apk["AREA.apk"]
    images --> release["GitHub release"]
    apk --> release
    release -->|"deploy.yml: signed request"| hook["Host: webhook.py"]
    hook --> start["deploy.sh: pull and start vX.Y.Z"]
    start --> ok{{"Started, and /ping, /version<br/>and the web answer?"}}
    ok -->|"yes"| done["Deployed (0)"]
    ok -->|"no"| back{{"Previous release starts<br/>and passes the check?"}}
    back -->|"yes"| rolled["Rolled back (1), job in red"]
    back -->|"no, or there is none"| failed["Failed (4 or 5), job in red"]
```

A push to `main` only publishes the images on GHCR, tagged with the commit. The GitHub release carries the APK and the changelog.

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

After starting a release, the host retries these checks until they all pass, for at least a minute before giving up:

1. `GET /ping` answers.
2. `GET /version` answers the version that was asked for.
3. The web client is served.

If any of them fails, or an image cannot be pulled, the host starts the previous release again and checks it. The job in GitHub ends in red and says so. `/healthz` is not used.

`deploy.sh` ends with one of these codes:

| Code | Meaning | The job says |
|---|---|---|
| 0 | Deployed | `is deployed` |
| 1 | It failed, and the previous release is running again | `the previous release is running again` |
| 2 | Not a version tag, or an unknown one. Nothing changed | `could not be deployed` |
| 3 | Another deployment is running. Nothing changed | `could not be deployed` |
| 4 | It failed, and so did the rollback | `could not be deployed` |
| 5 | It failed, and there is no previous release to go back to | `could not be deployed` |

For 2 to 5, the reason is in the log on the host: `sudo journalctl -u area-deploy`.

**The database is not rolled back.** The previous release starts on the newer schema, so a migration may only add things: never rename or drop a column that the previous release reads.

### Provoke a rollback

Tag a release candidate that cannot start, on a branch that is never merged:

1. Create a branch and set `ENTRYPOINT ["/missing"]` in `server/Dockerfile`.
2. Commit, tag it `v1.0.1-rc1` and push the tag.
3. The deployment ends in red, and `/version` still answers the previous release.

`make test-deploy` does the same on your machine with a local registry, and runs in CI. It needs Linux: macOS has no `flock` and does not set up `127.0.0.2`.

## Set up (once)

### Host

It needs an x86_64 machine with Docker Compose 2.24 or later, Git, make, openssl, curl, Python 3 and an HTTPS proxy. Nobody copies code to it: the clone only brings the Compose files, and the application arrives in the images.

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin area
sudo usermod -aG docker area
sudo mkdir -p /opt/area /opt/area-deploy && sudo chown area: /opt/area
sudo -u area git clone https://github.com/polcortadellas/AREA.git /opt/area
sudo -u area make -C /opt/area env FROM=.env.prod.example
sudo chmod 600 /opt/area/.env
```

Then replace the `<...>` in `/opt/area/.env` and add the OAuth keys (see [OAuth apps](#oauth-apps)). The secrets are already filled in with `openssl`. To make one by hand: `openssl rand -base64 32` for `TOKEN_ENCRYPTION_KEY`, `openssl rand -hex 24` for the others.

Install the webhook:

```bash
cd /opt/area
sudo cp deploy/deploy.sh deploy/webhook.py /opt/area-deploy/
sudo cp deploy/area-deploy.service /etc/systemd/system/
printf 'AREA_DIR=/opt/area\nDEPLOY_HOST=127.0.0.1\nDEPLOY_HMAC_KEY=%s\n' "$(openssl rand -hex 32)" | sudo install -m 600 /dev/stdin /etc/area-deploy.env
sudo systemctl enable --now area-deploy
```

The two scripts live outside the clone because `deploy.sh` checks out another version while it runs. Copy them again when they change.

The user `area` has no password or shell, but the `docker` group gives it the same power as root on the host.

### HTTPS proxy

| Domain | Goes to |
|---|---|
| `<APP_DOMAIN>` | web client, port 18081 |
| `<API_DOMAIN>` | API, port 18080 |
| `<DEPLOY_DOMAIN>` | webhook, port 9000 |

The API needs its own domain because it shares paths such as `/auth/google/callback` with the web client. The proxy talks plain `http` to the three. No websockets are used.

If the proxy runs in a container (Nginx Proxy Manager), `127.0.0.1` is the container itself. Use the gateway of its Docker network as the destination, and set the same address in `DEPLOY_HOST` (`/etc/area-deploy.env`), `API_BIND` and `WEB_BIND` (`.env`):

```bash
docker inspect nginx-proxy-manager --format '{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}'
```

**`ufw` does not protect the ports that Docker publishes.** Docker adds its own `iptables` rules, which are read before those of `ufw`, so a published port stays open even with `ufw deny`. That is why `API_BIND` and `WEB_BIND` hold an address that only the host and its containers have. With `0.0.0.0`, the API would answer over plain HTTP on every network, without the proxy. Check it with `ss -ltn`: 18080 and 18081 must show that address, not `0.0.0.0`.

Open only ports 80 and 443 to the Internet. PostgreSQL and Redis publish no port. Mailpit shows every confirmation e-mail, so it is only reachable from the host: `ssh -L 8025:127.0.0.1:8025 <host>`.

The API limits logins per client address, which it reads from the proxy's `X-Forwarded-For` header. Nginx Proxy Manager sends it by default. Set `TRUSTED_PROXIES` in `.env` to the network those requests come from. When the proxy uses the published port, that is AREA's own Docker network, not the proxy's. `172.16.0.0/12` covers most Docker networks, but Docker can also pick `192.168.x.x`. Check it after a failed login: `docker compose logs api | grep 'login failed'` must show your public address. If it shows a private one, add its network.

### OAuth apps

| Provider | Redirect URI |
|---|---|
| Google | `https://<API_DOMAIN>/auth/google/callback` and `https://<API_DOMAIN>/services/google/callback` |
| GitHub | `https://<API_DOMAIN>/services/github/callback` |
| Spotify | `https://<API_DOMAIN>/services/spotify/callback` |
| Notion | `https://<API_DOMAIN>/services/notion/callback` |

- A GitHub OAuth app has only one callback URL, so staging needs its own app.
- Google in testing mode only lets in the accounts under Audience > Test users, the owner included.

### E-mail provider

As it is, staging sends every e-mail to its own Mailpit, so a person who signs up does not receive the link. To send real e-mails, set these in `/opt/area/.env`:

| Variable | Value |
|---|---|
| `SMTP_HOST` | SMTP server of the provider |
| `SMTP_PORT` | `587` |
| `SMTP_USERNAME` | SMTP username of the provider |
| `SMTP_PASSWORD` | SMTP password or key, between single quotes if it has a `$` |
| `SMTP_FROM` | `AREA <address>`, with an address or domain verified at the provider |

The host must be able to reach port 587 of the provider: some hosting companies block it. The login needs STARTTLS, so port 465 does not work.

Then start the release again as below, sign up with a real address and check that the link arrives. If it does not, look at the logs of `api`: `SMTP login refused with code 535` means a wrong username or password.

### Apply a change in `.env`

After changing `.env`, start the running release again. Do it only while no deployment is running, or the two collide:

```bash
sudo -u area sh -c 'cd /opt/area && AREA_VERSION=v1.0.0 docker compose -f compose.yaml -f compose.release.yaml up -d --no-build'
```

### GitHub

Settings > Secrets and variables > Actions:

| Secret | Value |
|---|---|
| `STAGING_API_URL` | Public URL of the API, the same as `PUBLIC_API_URL` on the host. It is built into the web image, so set it **before** the first push to `main` |
| `DEPLOY_WEBHOOK_URL` | Public HTTPS URL of the webhook |
| `DEPLOY_HMAC_KEY` | The key in `/etc/area-deploy.env` |

After the first run, make the packages `area-server` and `area-web` public (profile > Packages > Package settings > Change visibility). Until then the host cannot pull them.

The very first push of each image may end in `denied` while GitHub creates the package. Run the failed jobs again: `gh run rerun <run id> --failed`.

## Security

- Each request is signed with HMAC-SHA256 over its timestamp and body. Requests older than 5 minutes, already used, or with anything but a version tag are refused.
- The host runs one fixed script, and the version is its only argument.
- The host address is only in GitHub secrets.
- The APK is signed with the debug key that is in the repository. It installs, but it does not prove who built it.
