#!/usr/bin/env bash
# Deploys a published release on this host and puts the previous one back if the check fails.
# Nothing is built here. Usage: AREA_DIR=<clone> deploy.sh vX.Y.Z[-rcN]   (docs/RELEASE.md)
# Install it outside the clone: it checks out another version of the clone while it runs.
# Exit codes: 0 deployed, 1 rolled back, 2 bad or unknown version, 3 another deployment is
# running, 4 the rollback failed, 5 it failed and there was no previous release.
set -euo pipefail

tag=${1:-}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+(-rc[0-9]+)?$ ]] || { echo "not a version tag: $tag" >&2; exit 2; }
cd "${AREA_DIR:?set it to the clone of the repository}"

releases=${AREA_RELEASES_URL:-https://github.com/polcortadellas/AREA/releases/download}
state=.git/area-release # last release that passed its check
exec 9>.git/area-deploy.lock
flock -n 9 || { echo "another deployment is running" >&2; exit 3; }

# Same precedence as Compose: the environment, then .env, then the default
setting() {
  local value=${!1:-}
  [ -n "$value" ] || value=$(sed -n "s/^$1=//p" .env | tail -n 1)
  echo "${value:-$2}"
}

# The address to reach a port published on $1
host() {
  local bind
  bind=$(setting "$1" 0.0.0.0)
  if [ "$bind" = 0.0.0.0 ]; then bind=127.0.0.1; fi
  echo "$bind"
}

compose() {
  AREA_VERSION=$1 docker compose -f compose.yaml -f compose.release.yaml "${@:2}"
}

start() {
  git checkout -q --detach "refs/tags/$1" &&
    mkdir -p dist &&
    curl -fsSL --retry 3 -o dist/AREA.apk.new "$releases/$1/AREA.apk" &&
    mv dist/AREA.apk.new dist/AREA.apk &&
    compose "$1" pull -q api web &&
    compose "$1" up -d --no-build --remove-orphans
}

# The API answers, it is the version we asked for, and the web client is served
check() {
  local api web
  api=http://$(host API_BIND):$(setting API_PORT 8080)
  web=http://$(host WEB_BIND):$(setting WEB_PORT 8081)
  for _ in $(seq "${CHECK_TRIES:-30}"); do
    if curl -fsS -m 3 "$api/ping" >/dev/null 2>&1 &&
      curl -fsS -m 3 "$api/version" 2>/dev/null | grep -Fq "\"version\":\"$1\"" &&
      curl -fsS -m 3 -o /dev/null "$web/" 2>/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

git fetch -q --tags --force origin
git rev-parse -q --verify "refs/tags/$tag^{commit}" >/dev/null || { echo "unknown release: $tag" >&2; exit 2; }
previous=$(cat "$state" 2>/dev/null || true)

echo "deploying $tag (running: ${previous:-nothing})"
if start "$tag" && check "$tag"; then
  echo "$tag" >"$state"
  echo "deployed $tag"
  exit 0
fi

echo "$tag failed its check" >&2
compose "$tag" logs --tail 20 api >&2 || true
if [ -z "$previous" ]; then
  echo "no previous release to go back to" >&2
  exit 5
fi
if start "$previous" && check "$previous"; then
  echo "rolled back to $previous" >&2
  exit 1
fi
echo "ROLLBACK to $previous FAILED" >&2
exit 4
