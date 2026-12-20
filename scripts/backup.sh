#!/bin/sh
# Runs in the `backup` service of compose.yaml: one pg_dump every BACKUP_INTERVAL
# into /backups, keeping the newest BACKUP_RETENTION files. Restore with ./restore.sh.
set -eu

dir=/backups
retry=10
# What users cannot recreate by themselves. No backup is taken while one of these is missing.
tables='users user_services workflows nodes edges'

die() {
  echo "backup: $*" >&2
  exit 1
}

number=${BACKUP_INTERVAL%[smhd]}
case "$number" in
  '' | 0* | *[!0-9]*) die "BACKUP_INTERVAL must be a positive whole number followed by s, m, h or d, such as 15m" ;;
esac
case "$BACKUP_INTERVAL" in
  *s) interval=$number ;;
  *m) interval=$((number * 60)) ;;
  *h) interval=$((number * 3600)) ;;
  *d) interval=$((number * 86400)) ;;
  *) die "BACKUP_INTERVAL needs a unit: s, m, h or d, such as 15m" ;;
esac
case "$BACKUP_RETENTION" in
  '' | 0* | *[!0-9]*) die "BACKUP_RETENTION must be a positive whole number" ;;
esac

# Dumps hold personal data: only the owner of the backup folder can read them.
umask 077
owner=$(stat -c %u:%g "$dir")

# The names sort by date
backups() {
  find "$dir" -maxdepth 1 -name 'area-*.dump' | sort
}

backup() {
  # A destroyed database must not be dumped: the bad files would push out the good ones.
  missing=$(psql -XAtc "SELECT string_agg(t, ', ') FROM unnest(string_to_array('$tables', ' ')) t
    WHERE to_regclass('public.' || t) IS NULL") || return 1
  if [ -n "$missing" ]; then
    echo "backup: skipped, missing tables: $missing" >&2
    return 1
  fi
  file=$dir/area-$(date -u -d "@$1" +%Y%m%dT%H%M%SZ).dump
  # Written under another name first, so a *.dump file is always complete
  pg_dump --format=custom --no-owner --file="$file.tmp" || return 1
  chown "$owner" "$file.tmp" || return 1
  # The age of a backup is the age of its data, which is when the dump started
  touch -d "@$1" "$file.tmp" || return 1
  mv "$file.tmp" "$file" || return 1
  echo "backup: wrote ${file##*/} ($(stat -c %s "$file") bytes)"
}

rotate() {
  backups | head -n "-$BACKUP_RETENTION" | while IFS= read -r old; do
    rm -f "$old"
    echo "backup: deleted ${old##*/}"
  done
}

rm -f "$dir"/area-*.dump.tmp
echo "backup: every $BACKUP_INTERVAL, keeping the newest $BACKUP_RETENTION"

# After a restart, wait only for what is left of the interval
next=0
last=$(backups | tail -n 1)
if [ -n "$last" ]; then
  next=$(($(stat -c %Y "$last") + interval))
fi

while true; do
  now=$(date +%s)
  if [ "$next" -gt "$((now + interval))" ]; then
    next=$now # the clock went back
  fi
  if [ "$next" -gt "$now" ]; then
    sleep "$((next - now))"
    now=$(date +%s)
  fi
  if backup "$now"; then
    rotate
    next=$((now + interval))
  else
    echo "backup: no backup taken, trying again in ${retry}s" >&2
    sleep "$retry"
  fi
done
