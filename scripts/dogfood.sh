#!/usr/bin/env bash
# Creates the team notification workflows (F-20) on a running AREA server:
# PR opened, review requested and CI failed on our repository -> Discord #area-avisos.
#
# Before running it, log in to AREA with the account that will own them and link
# GitHub on the Services page (the triggers use that account's GitHub token).
#
# Usage: AREA_EMAIL=... AREA_PASSWORD=... scripts/dogfood.sh
#   AREA_URL                     API address, default http://localhost:8080
#   DOGFOOD_REPO                 repository to watch, default polcortadellas/AREA
#   DISCORD_AVISOS_WEBHOOK_URL   webhook of #area-avisos, read from .env when not set
# Workflows that already exist with the same name are left as they are.
set -euo pipefail

cd "$(dirname "$0")/.."

command -v jq >/dev/null || { echo "jq is needed: sudo apt install jq" >&2; exit 2; }

api=${AREA_URL:-http://localhost:8080}
repo=${DOGFOOD_REPO:-polcortadellas/AREA}
webhook=${DISCORD_AVISOS_WEBHOOK_URL:-}
if [ -z "$webhook" ] && [ -f .env ]; then
  webhook=$(grep -E '^DISCORD_AVISOS_WEBHOOK_URL=' .env | cut -d= -f2- || true)
fi
: "${AREA_EMAIL:?set AREA_EMAIL}" "${AREA_PASSWORD:?set AREA_PASSWORD}"
[ -n "$webhook" ] || { echo "Set DISCORD_AVISOS_WEBHOOK_URL (env or .env)" >&2; exit 2; }

token=$(jq -n --arg e "$AREA_EMAIL" --arg p "$AREA_PASSWORD" '{email: $e, password: $p}' |
  curl -fsS "$api/auth/login" -H 'Content-Type: application/json' -d @- | jq -r .access_token)
existing=$(curl -fsS "$api/workflows" -H "Authorization: Bearer $token" | jq -r '.[].name')

# create NAME TRIGGER MESSAGE: one trigger on $repo -> one Discord message.
create() {
  if grep -qxF "$1" <<<"$existing"; then
    echo "exists:  $1"
    return
  fi
  local body code
  body=$(jq -n --arg name "$1" --arg type "$2" --arg repo "$repo" --arg hook "$webhook" --arg msg "$3" '{
    name: $name, enabled: true,
    nodes: [
      {id: "event", kind: "trigger", type: $type, config: {repo: $repo}},
      {id: "notify", kind: "reaction", type: "discord.send_message", config: {webhook_url: $hook, content: $msg}}
    ],
    edges: [{from: "event", to: "notify"}]
  }')
  code=$(curl -sS -o /tmp/dogfood.$$ -w '%{http_code}' "$api/workflows" \
    -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d "$body")
  if [ "$code" = 201 ]; then
    echo "created: $1"
  else
    # The answer never holds the webhook: validation errors name the field, not its value.
    echo "failed:  $1 ($code) $(cat /tmp/dogfood.$$)" >&2
    rm -f /tmp/dogfood.$$
    exit 1
  fi
  rm -f /tmp/dogfood.$$
}

# Message format agreed for #area-avisos: who, what, link.
create "Avisos: PR opened" github.new_pr \
  '🔀 **{{ trigger.author }}** opened PR #{{ trigger.number }}: {{ trigger.title }} (`{{ trigger.head }}` → `{{ trigger.base }}`)
{{ trigger.url }}'
create "Avisos: review requested" github.review_requested \
  '👀 **{{ trigger.reviewer }}**, your review is requested on #{{ trigger.number }}: {{ trigger.title }}
{{ trigger.url }}'
create "Avisos: CI failed" github.ci_failed \
  '❌ **{{ trigger.workflow }}** failed on `{{ trigger.branch }}` (pushed by {{ trigger.actor }})
{{ trigger.url }}'
