#!/usr/bin/env bash
# Creates the multi-step demo workflow (F-15) on a running AREA server:
# a failed CI run is posted to Discord and, when it is on the watched branch,
# also gets a GitHub issue, a Discord follow-up with its link and a log file in
# Google Drive; on any other branch it only gets a short note. See "Multi-step demo" in README.md.
#
# Before running it, log in to AREA with the account that will own it and link
# GitHub and Google on the Services page.
#
# Usage: AREA_EMAIL=... AREA_PASSWORD=... scripts/demo-chain.sh
#   AREA_URL           API address, default http://localhost:8080
#   DEMO_REPO          repository to watch and open issues in, default polcortadellas/AREA
#   DEMO_BRANCH        branch whose failures open an issue, default dev
#   DEMO_WEBHOOK_URL   Discord webhook, default DISCORD_AVISOS_WEBHOOK_URL (env or .env)
# A workflow that already exists with the same name is left as it is.
set -euo pipefail

cd "$(dirname "$0")/.."

command -v jq >/dev/null || { echo "jq is needed: sudo apt install jq" >&2; exit 2; }

name="CI failure follow-up"
api=${AREA_URL:-http://localhost:8080}
repo=${DEMO_REPO:-polcortadellas/AREA}
branch=${DEMO_BRANCH:-dev}
webhook=${DEMO_WEBHOOK_URL:-${DISCORD_AVISOS_WEBHOOK_URL:-}}
if [ -z "$webhook" ] && [ -f .env ]; then
  webhook=$(grep -E '^DISCORD_AVISOS_WEBHOOK_URL=' .env | cut -d= -f2- || true)
fi
: "${AREA_EMAIL:?set AREA_EMAIL}" "${AREA_PASSWORD:?set AREA_PASSWORD}"
[ -n "$webhook" ] || { echo "Set DEMO_WEBHOOK_URL or DISCORD_AVISOS_WEBHOOK_URL" >&2; exit 2; }

token=$(jq -n --arg e "$AREA_EMAIL" --arg p "$AREA_PASSWORD" '{email: $e, password: $p}' |
  curl -fsS "$api/auth/login" -H 'Content-Type: application/json' -d @- | jq -r .access_token)
if curl -fsS "$api/workflows" -H "Authorization: Bearer $token" | jq -r '.[].name' | grep -qxF "$name"; then
  echo "exists:  $name"
  exit 0
fi

body=$(jq -n --arg name "$name" --arg repo "$repo" --arg branch "$branch" --arg hook "$webhook" '{
  name: $name, enabled: true,
  nodes: [
    {id: "ci", kind: "trigger", type: "github.ci_failed", config: {repo: $repo}},
    {id: "alert", kind: "reaction", type: "discord.send_message", config: {webhook_url: $hook,
      content: "❌ **{{ ci.workflow }}** failed on `{{ ci.branch }}` (pushed by {{ ci.actor }})\n{{ ci.url }}"}},
    {id: "on_branch", kind: "condition", type: "compare", config: {left: "{{ ci.branch }}", op: "equal", right: $branch}},
    {id: "issue", kind: "reaction", type: "github.create_issue", config: {repo: $repo,
      title: "CI failed on {{ ci.branch }}: {{ ci.workflow }}",
      body: "{{ ci.workflow }} failed on commit {{ ci.commit }}, pushed by {{ ci.actor }}.\n\nRun: {{ ci.url }}\nDiscord alert: message {{ alert.message_id }}\n\nOpened by AREA."}},
    {id: "followup", kind: "reaction", type: "discord.send_message", config: {webhook_url: $hook,
      content: "📌 Tracking issue #{{ issue.number }} for the failure on `{{ ci.branch }}`: {{ issue.url }}"}},
    {id: "log", kind: "reaction", type: "google.create_drive_file", config: {
      name: "CI failure {{ ci.branch }} {{ ci.commit }}",
      content: "Workflow: {{ ci.workflow }}\nBranch: {{ ci.branch }}\nCommit: {{ ci.commit }}\nPushed by: {{ ci.actor }}\nRun: {{ ci.url }}\nIssue: {{ issue.url }}\n"}},
    {id: "other_branch", kind: "reaction", type: "discord.send_message", config: {webhook_url: $hook,
      content: "No issue opened: `{{ ci.branch }}` is not `\($branch)`."}}
  ],
  edges: [
    {from: "ci", to: "alert"},
    {from: "alert", to: "on_branch"},
    {from: "on_branch", to: "issue", branch: "true"},
    {from: "on_branch", to: "other_branch", branch: "false"},
    {from: "issue", to: "followup"},
    {from: "followup", to: "log"}
  ]
}')

out=$(mktemp)
trap 'rm -f "$out"' EXIT
code=$(curl -sS -o "$out" -w '%{http_code}' "$api/workflows" \
  -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d "$body")
if [ "$code" != 201 ]; then
  # The answer never holds the webhook: validation errors name the field, not its value.
  echo "failed:  $name ($code) $(cat "$out")" >&2
  exit 1
fi
echo "created: $name"
