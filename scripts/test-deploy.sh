#!/usr/bin/env bash
# End-to-end test of deploy/: releases, a broken one that rolls back, a redeploy and
# refused requests, with a local registry in place of GHCR and its own Compose project.
# Needs Linux, docker, curl, jq, openssl and python3. Usage: scripts/test-deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
export COMPOSE_PROJECT_NAME=area-deploy-test
export API_PORT=18280 WEB_PORT=18281 MAILPIT_UI_PORT=18225 API_BIND=127.0.0.2 WEB_BIND=127.0.0.2
export AREA_DIR=$tmp/clone AREA_REGISTRY=localhost:15000/area AREA_RELEASES_URL=file://$tmp/releases
export DEPLOY_PORT=19000 DEPLOY_HOST=127.0.0.2 DEPLOY_WEBHOOK_URL=http://127.0.0.2:19000 DEPLOY_HMAC_KEY CHECK_TRIES=10 POLL_SECONDS=1
DEPLOY_HMAC_KEY=$(openssl rand -hex 32)

cleanup() {
  status=$?
  [ "$status" -eq 0 ] || cat "$tmp/webhook.log" || true
  [ -z "${webhook:-}" ] || kill "$webhook" 2>/dev/null || true
  [ -z "${stubbed:-}" ] || kill "$stubbed" 2>/dev/null || true
  (cd "$AREA_DIR" && AREA_VERSION=v0.0.1 docker compose -f compose.yaml -f compose.release.yaml down -v --remove-orphans) >/dev/null 2>&1 || true
  docker rm -f area-deploy-registry >/dev/null 2>&1 || true
  docker image ls -q "$AREA_REGISTRY/*" | sort -u | xargs -r docker image rm -f >/dev/null 2>&1 || true
  rm -rf "$tmp"
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

running() {
  local version
  version=$(curl -fsS "http://$API_BIND:$API_PORT/version" | jq -r '.version + " " + .commit')
  [ "$version" = "$1 $commit" ] || fail "running $version, expected $1 $commit"
}

# expect CODE VERSION TIMESTAMP KEY: one signed request, straight to the webhook
expect() {
  local body signature code
  body=$(jq -nc --arg v "$2" '{version: $v}')
  signature=$(printf '%s.%s' "$3" "$body" | openssl dgst -sha256 -hmac "$4" -r | cut -d' ' -f1)
  code=$(curl -s -o /dev/null -w '%{http_code}' -H "X-Area-Timestamp: $3" -H "X-Area-Signature: $signature" -d "$body" "$DEPLOY_WEBHOOK_URL")
  [ "$code" = "$1" ] || fail "request for '$2' answered $code, expected $1"
}

echo "== Both .env examples hold the same variables"
names() { grep -oE '^[A-Z_]+=' "$1" | sort; }
diff <(names .env.example) <(names .env.prod.example) || fail "add the variable to both files"

echo "== Publish v0.0.1, v0.0.2 and a broken v0.0.3"
docker run -d --name area-deploy-registry -p 127.0.0.1:15000:5000 registry:2 >/dev/null
mkdir "$tmp/origin"
git ls-files -co --exclude-standard | tar -cf - --ignore-failed-read -T - | tar -xf - -C "$tmp/origin"
(
  cd "$tmp/origin"
  git init -q
  git add -A
  git -c user.name=test -c user.email=test@example.com commit -q -m test
  for v in v0.0.1 v0.0.2 v0.0.3; do git tag "$v"; done
)
git clone -q "$tmp/origin" "$AREA_DIR"
make -s -C "$AREA_DIR" env FROM=.env.prod.example
grep -q "=change-me" "$AREA_DIR/.env" && fail "a secret was not filled in"
commit=$(git -C "$AREA_DIR" rev-parse HEAD)
docker build -q -t "$AREA_REGISTRY/area-server:v0.0.1" --build-arg "COMMIT=$commit" server >/dev/null
printf 'FROM %s\nENTRYPOINT ["/missing"]\n' "$AREA_REGISTRY/area-server:v0.0.1" |
  docker build -q -t "$AREA_REGISTRY/area-server:v0.0.3" - >/dev/null
# The web client itself is not under test
printf 'FROM nginx:1.30-alpine\nRUN sed -i "s/listen .*80;/listen 8080;/" /etc/nginx/conf.d/default.conf\n' |
  docker build -q -t "$AREA_REGISTRY/area-web:v0.0.1" - >/dev/null
docker tag "$AREA_REGISTRY/area-server:v0.0.1" "$AREA_REGISTRY/area-server:v0.0.2"
for v in v0.0.2 v0.0.3; do docker tag "$AREA_REGISTRY/area-web:v0.0.1" "$AREA_REGISTRY/area-web:$v"; done
for v in v0.0.1 v0.0.2 v0.0.3; do
  docker push -q "$AREA_REGISTRY/area-server:$v" >/dev/null
  docker push -q "$AREA_REGISTRY/area-web:$v" >/dev/null
  mkdir -p "$tmp/releases/$v"
  echo "$v" >"$tmp/releases/$v/AREA.apk"
done

# Installed outside the clone, as on the host
mkdir "$tmp/bin"
cp deploy/deploy.sh deploy/webhook.py "$tmp/bin/"

echo "== A failed first deployment is not reported as a rollback (stubbed docker)"
mkdir "$tmp/stub"
printf '#!/bin/sh\nexit 1\n' >"$tmp/stub/docker"
chmod +x "$tmp/stub/docker"
PATH=$tmp/stub:$PATH DEPLOY_PORT=19001 python3 "$tmp/bin/webhook.py" >"$tmp/stubbed.log" 2>&1 &
stubbed=$!
first=http://$DEPLOY_HOST:19001
for _ in $(seq 20); do curl -fs "$first" >/dev/null && break; sleep 0.2; done
if answer=$(DEPLOY_WEBHOOK_URL=$first deploy/request.sh v0.0.1); then fail "a failed first deployment was accepted"; fi
grep -q "could not be deployed" <<<"$answer" || fail "the job says: $answer"
grep -q "no previous release to go back to" "$tmp/stubbed.log" || fail "$(cat "$tmp/stubbed.log")"

python3 "$tmp/bin/webhook.py" >"$tmp/webhook.log" 2>&1 &
webhook=$!
for _ in $(seq 20); do curl -fs "$DEPLOY_WEBHOOK_URL" >/dev/null && break; sleep 0.2; done

echo "== Requests that must be refused"
now=$(date +%s)
expect 401 v0.0.1 "$now" "another key"
expect 401 v0.0.1 "$((now - 600))" "$DEPLOY_HMAC_KEY"
expect 400 'v0.0.1; id' "$now" "$DEPLOY_HMAC_KEY"
expect 401 'v0.0.1; id' "$now" "$DEPLOY_HMAC_KEY" # the same request again

echo "== Two releases"
deploy/request.sh v0.0.1
running v0.0.1
deploy/request.sh v0.0.2
running v0.0.2

echo "== A broken release rolls back by itself"
if deploy/request.sh v0.0.3; then fail "v0.0.3 was accepted"; fi
running v0.0.2
grep -q v0.0.2 "$AREA_DIR/dist/AREA.apk" || fail "the APK is not the one of v0.0.2"

echo "== An unknown release changes nothing"
if deploy/request.sh v9.9.9; then fail "v9.9.9 was accepted"; fi
running v0.0.2

echo "== An earlier release again"
deploy/request.sh v0.0.1
running v0.0.1

echo "PASS"
