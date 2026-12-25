#!/usr/bin/env bash
# End-to-end test of the backup service and ./restore.sh, in its own Compose project
# with its own volumes and ports: a running AREA stack is not touched.
# Needs docker, curl, jq and openssl. Usage: scripts/test-backup.sh
set -euo pipefail

cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
mkdir "$tmp/backups"
api=http://localhost:18080

export COMPOSE_PROJECT_NAME=area-backup-test
export COMPOSE_ENV_FILES=$tmp/env
export BACKUP_DIR=$tmp/backups BACKUP_INTERVAL=3s BACKUP_RETENTION=3
export API_PORT=18080 MAILPIT_UI_PORT=18025
export DUMMY_SERVICE=true # the test workflow uses it
# The variables are exported too, so nothing in the caller's shell replaces them
export POSTGRES_USER=area POSTGRES_DB=area
export POSTGRES_PASSWORD REDIS_PASSWORD JWT_SECRET TOKEN_ENCRYPTION_KEY
POSTGRES_PASSWORD=$(openssl rand -hex 24)
REDIS_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 24)
TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32)
touch "$COMPOSE_ENV_FILES"

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then
    docker compose logs --tail 40 api backup postgres || true
  fi
  docker compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$tmp"
  exit "$status"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

step() {
  echo "== $*"
}

sql() {
  docker compose exec -T postgres psql -U area -d area -XAtq -v ON_ERROR_STOP=1 -c "$1" </dev/null
}

# Every row that must come back, as one hash (the scheduler moves poll_cursor by itself)
fingerprint() {
  sql "SELECT md5(concat(
    (SELECT string_agg(u::text, '|' ORDER BY id) FROM users u),
    (SELECT string_agg(s::text, '|' ORDER BY id) FROM user_services s),
    (SELECT string_agg((to_jsonb(w) - 'poll_cursor')::text, '|' ORDER BY id) FROM workflows w),
    (SELECT string_agg(n::text, '|' ORDER BY id) FROM nodes n),
    (SELECT string_agg(e::text, '|' ORDER BY id) FROM edges e)))"
}

newest() {
  find "$BACKUP_DIR" -name 'area-*.dump' | sort | tail -n 1
}

# Waits for a backup that started after this call and copies it out of the rotation
save_backup() {
  local before
  before=$(newest)
  for _ in $(seq 60); do
    if [ "$(newest)" != "$before" ]; then
      cp "$(newest)" "$1"
      return
    fi
    sleep 0.5
  done
  fail "no new backup in 30 s"
}

call() {
  curl -fsS -H 'Content-Type: application/json' "$@"
}

credentials='{"email":"restore@example.com","password":"correct horse battery staple"}'
login() {
  token=$(call "$api/auth/login" -d "$credentials" | jq -er .access_token)
}

# The product works: sign in, see the workflow, and a run of it succeeds
check_product() {
  local id run status
  login
  id=$(call -H "Authorization: Bearer $token" "$api/workflows" | jq -er '.[0].id')
  run=$(call -H "Authorization: Bearer $token" -X POST "$api/workflows/$id/trigger" | jq -er .id)
  for _ in $(seq 30); do
    status=$(call -H "Authorization: Bearer $token" "$api/runs/$run" | jq -r .status)
    [ "$status" = SUCCEEDED ] && return
    sleep 1
  done
  fail "run $run ended as $status"
}

step "Start the stack and create a user, a linked account and a workflow"
docker compose up --build -d --quiet-pull mailpit api worker scheduler backup
for _ in $(seq 60); do
  curl -fsS "$api/ping" >/dev/null 2>&1 && break
  sleep 1
done
call "$api/auth/register" -d "$credentials" >/dev/null
sql "UPDATE users SET email_verified_at = now();
     INSERT INTO user_services (user_id, service, access_token_enc, refresh_token_enc)
     SELECT id, 'github', decode(md5(random()::text), 'hex'), decode(md5(random()::text), 'hex') FROM users"
login
call -H "Authorization: Bearer $token" "$api/workflows" -d '{"name":"Survivor","nodes":[
  {"id":"start","kind":"trigger","type":"dummy.counter","config":{}},
  {"id":"echo","kind":"reaction","type":"dummy.echo","config":{"message":"Still here"}}],
  "edges":[{"from":"start","to":"echo"}]}' >/dev/null
check_product
expected=$(fingerprint)
save_backup "$tmp/good.dump"

step "Old backups are deleted"
for _ in 1 2 3; do save_backup "$tmp/last.dump"; done
sleep 1
count=$(find "$BACKUP_DIR" -name 'area-*.dump' | wc -l)
[ "$count" -le "$BACKUP_RETENTION" ] || fail "$count backups kept, expected at most $BACKUP_RETENTION"

step "The backup service does not hold the keys"
if docker compose exec -T backup env </dev/null | grep -E '^(TOKEN_ENCRYPTION|JWT_)'; then
  fail "a key is in the environment of the backup service"
fi
docker compose exec -T postgres pg_restore -f - <"$tmp/good.dump" >"$tmp/good.sql"
if grep -Fq -e "$TOKEN_ENCRYPTION_KEY" -e "$JWT_SECRET" -e "$POSTGRES_PASSWORD" "$tmp/good.sql"; then
  fail "a key or password is in the backup"
fi

step "A damaged or missing file is refused and changes nothing"
head -c "$(($(stat -c %s "$tmp/good.dump") / 2))" "$tmp/good.dump" >"$tmp/damaged.dump"
for bad in "$tmp/damaged.dump" "$tmp/missing.dump"; do
  if ./restore.sh "$bad" >"$tmp/out" 2>&1; then
    fail "restore.sh accepted $bad"
  fi
done
[ "$(fingerprint)" = "$expected" ] || fail "a refused restore changed the data"

# One at a time: each missing table alone must stop the backups
for table in users user_services workflows nodes edges; do
  step "A destroyed $table table stops the backups and comes back"
  sql "DROP TABLE $table CASCADE" 2>/dev/null
  sleep 1 # a dump that was already running ends
  files=$(ls "$BACKUP_DIR")
  sleep 8
  [ "$(ls "$BACKUP_DIR")" = "$files" ] || fail "the database was backed up without $table"
  ./restore.sh "$tmp/good.dump"
  [ "$(fingerprint)" = "$expected" ] || fail "the restored data is different"
done
check_product

step "A deleted volume comes back"
docker compose down -v
./restore.sh "$tmp/good.dump"
[ "$(fingerprint)" = "$expected" ] || fail "the restored data is different"
check_product

echo "PASS"
