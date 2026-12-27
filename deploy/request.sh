#!/usr/bin/env bash
# Asks the staging host to deploy a release and waits for the result (used by deploy.yml).
# Usage: DEPLOY_WEBHOOK_URL=... DEPLOY_HMAC_KEY=... deploy/request.sh vX.Y.Z
set -euo pipefail

version=$1
: "${DEPLOY_WEBHOOK_URL:?add it to the repository secrets, see docs/RELEASE.md}" "${DEPLOY_HMAC_KEY:?add it to the repository secrets, see docs/RELEASE.md}"

body="{\"version\":\"$version\"}"
now=$(date +%s)
# Python, so the key never appears in the arguments of a process
signature=$(python3 -c 'import hashlib, hmac, os, sys
print(hmac.new(os.environ["DEPLOY_HMAC_KEY"].encode(), sys.argv[1].encode(), hashlib.sha256).hexdigest())' "$now.$body")

curl -fsS -m 20 -H 'Content-Type: application/json' -H "X-Area-Timestamp: $now" -H "X-Area-Signature: $signature" \
  -d "$body" "$DEPLOY_WEBHOOK_URL"
echo

for _ in $(seq 120); do
  sleep "${POLL_SECONDS:-5}"
  # The proxy may fail for a moment while the stack restarts
  answer=$(curl -fsS -m 10 "$DEPLOY_WEBHOOK_URL" || true)
  case $answer in
    *'"deployed"'*) echo "$version is deployed"; exit 0 ;;
    *'"rolled_back"'*) echo "::error::$version failed its check on staging, the previous release is running again"; exit 1 ;;
    *'"failed"'*) echo "::error::$version could not be deployed, look at the log on the host"; exit 1 ;;
  esac
done
echo "::error::no result after 10 minutes"
exit 1
