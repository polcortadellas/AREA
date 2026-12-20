#!/usr/bin/env bash
# Usage: ./restore.sh <file>   e.g. ./restore.sh backups/area-20261212T120000Z.dump
# Replaces the whole database of the stack with a backup. Everything written after
# that backup is lost.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: ./restore.sh <file>" >&2
  echo "The backups are in backups/ (or BACKUP_DIR), the newest has the latest date in its name." >&2
  exit 2
fi
if [ ! -f "$1" ] || [ ! -r "$1" ]; then
  echo "$1 does not exist or cannot be read." >&2
  exit 2
fi
file=$(realpath "$1")
cd "$(dirname "$0")"

# Everything that uses the database
services=(api worker scheduler backup)

# Runs a shell command inside the postgres container
pg() {
  docker compose exec -T postgres sh -euc "$1"
}

# Also creates the container and an empty volume if they were deleted
docker compose up -d --wait postgres

start_services() {
  docker compose up -d "${services[@]}"
}
trap 'echo "Restore FAILED. Starting the services again." >&2; start_services' EXIT

echo "Stopping ${services[*]}"
docker compose stop "${services[@]}"

# Loaded into a second database, so a damaged file leaves the current data as it is
echo "Loading ${file##*/}"
pg 'dropdb -U "$POSTGRES_USER" --maintenance-db=postgres --if-exists --force "${POSTGRES_DB}_restore"
    createdb -U "$POSTGRES_USER" --maintenance-db=postgres -T template0 "${POSTGRES_DB}_restore"' </dev/null
pg 'pg_restore -U "$POSTGRES_USER" -d "${POSTGRES_DB}_restore" --no-owner --single-transaction --exit-on-error' <"$file"

pg 'dropdb -U "$POSTGRES_USER" --maintenance-db=postgres --if-exists --force "$POSTGRES_DB"
    psql -U "$POSTGRES_USER" -d postgres -Xq -v ON_ERROR_STOP=1 \
      -c "ALTER DATABASE \"${POSTGRES_DB}_restore\" RENAME TO \"$POSTGRES_DB\""' </dev/null

trap - EXIT
start_services

# The api answers once it has migrated the restored database
for _ in $(seq 30); do
  if docker compose exec -T backup wget -qO /dev/null http://api:8080/ping 2>/dev/null </dev/null; then
    echo "Restored ${file##*/}:"
    pg 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -X -c "SELECT
      (SELECT count(*) FROM users) AS users,
      (SELECT count(*) FROM user_services) AS linked_services,
      (SELECT count(*) FROM workflows) AS workflows"' </dev/null
    exit 0
  fi
  sleep 1
done
echo "The data is restored but the api does not answer: docker compose logs api" >&2
exit 1
