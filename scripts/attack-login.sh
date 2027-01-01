#!/usr/bin/env bash
# Password-guessing loop against POST /auth/login, kept as the SEC-AUTH evidence:
# the same loop is run before and after the rate limit (docs/security/SEC-AUTH.md).
# It only prints the status of each attempt, never the guessed password.
#
# Usage: scripts/attack-login.sh <email> [attempts] [api url]
set -euo pipefail

email=${1:?usage: scripts/attack-login.sh <email> [attempts] [api url]}
attempts=${2:-30}
api=${3:-http://localhost:8080}

declare -A seen=()
for i in $(seq 1 "$attempts"); do
  headers=$(mktemp)
  status=$(curl -s -o /dev/null -D "$headers" -w '%{http_code}' "$api/auth/login" \
    -H 'Content-Type: application/json' \
    -d "{\"email\": \"$email\", \"password\": \"guess-$i-$RANDOM\"}")
  retry=$(grep -i '^retry-after:' "$headers" | tr -d '\r' | awk '{print $2}' || true)
  rm -f "$headers"
  seen[$status]=$(( ${seen[$status]:-0} + 1 ))
  printf '%s attempt %2d: %s%s\n' "$(date -u +%H:%M:%S)" "$i" "$status" "${retry:+ (Retry-After: ${retry}s)}"
done

printf 'summary:'
for s in "${!seen[@]}"; do printf ' %s x%d' "$s" "${seen[$s]}"; done
echo
