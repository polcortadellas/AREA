#!/usr/bin/env bash
# Usage: scripts/check-logs.sh [log file]   (default: docker compose logs)
set -euo pipefail

cd "$(dirname "$0")/.."

logs=$(mktemp)
values=$(mktemp)
trap 'rm -f "$logs" "$values"' EXIT

if [ $# -gt 0 ]; then
  cp "$1" "$logs"
else
  docker compose logs --no-color >"$logs"
fi

if [ ! -s "$logs" ]; then
  echo "No logs to check: start the stack and run a workflow first." >&2
  exit 2
fi

patterns=(
  "JWT|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\."
  "Bearer token|[Bb]earer [A-Za-z0-9._~+/=-]{20,}"
  "GitHub token|(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"
  "Google token|(ya29\.[A-Za-z0-9_-]{20,}|1//[A-Za-z0-9_-]{20,})"
  # Spotify does not document its prefixes, these are the ones its tokens have
  "Spotify token|(^|[^A-Za-z0-9_-])(BQ|AQ)[A-Za-z0-9_-]{80,}"
  "Notion token|(ntn|nrt|secret)_[A-Za-z0-9]{30,}"
  "Discord webhook URL|discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+"
  "E-mail confirmation link|verify-email\?token=[A-Za-z0-9_-]+"
  "Password in a connection URL|[a-z]+://[^:/@[:space:]]+:[^@/[:space:]]+@"
)

services_of() {
  awk -F' [|] ' 'NF > 1 { gsub(/[[:space:]]+$/, "", $1); print $1; next } { print "unknown" }' |
    sort -u | paste -sd, -
}

found=0
leak() {
  echo "LEAK: $1 in $2"
  found=1
}

for entry in "${patterns[@]}"; do
  name=${entry%%|*}
  regex=${entry#*|}
  if grep -Eq -- "$regex" "$logs"; then
    leak "$name" "$(grep -E -- "$regex" "$logs" | services_of)"
  fi
done

if [ -f .env ]; then
  { grep -E '^[A-Z0-9_]*(SECRET|PASSWORD|TOKEN|KEY)[A-Z0-9_]*=' .env || true; } |
    cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' |
    awk 'length($0) >= 8 && $0 != "change-me"' >"$values"
  if [ -s "$values" ] && grep -Fq -f "$values" "$logs"; then
    leak "a secret value from .env" "$(grep -F -f "$values" "$logs" | services_of)"
  fi
fi

if [ $# -eq 0 ] && docker compose ps --status running --services 2>/dev/null | grep -qx postgres; then
  docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' >"$values" <<'SQL' || true
SELECT x FROM user_services,
  LATERAL (VALUES (access_token_enc), (refresh_token_enc)) AS t(v),
  LATERAL (VALUES (substr(encode(v, 'hex'), 11, 32)),
                  (substr(translate(encode(v, 'base64'), E'\n', ''), 9, 32))) AS n(x)
WHERE v IS NOT NULL AND length(x) >= 16;
SQL
  if [ -s "$values" ] && grep -Fq -f "$values" "$logs"; then
    leak "a stored token (encrypted)" "$(grep -F -f "$values" "$logs" | services_of)"
  fi
fi

if [ "$found" -eq 0 ]; then
  echo "No tokens or secrets found in $(wc -l <"$logs" | tr -d ' ') log lines."
fi
exit "$found"
