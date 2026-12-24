#!/usr/bin/env sh
# Prove that a backup restores: load it into a new scratch database, compare
# every table's row count with the .counts file, then drop the scratch database.
#
#   RESTORE_ADMIN_URL=postgresql://user@host/postgres restore-check.sh FILE.dump
#
# RESTORE_ADMIN_URL may be any database on the server to restore to; its role
# needs CREATEDB. This script only creates, fills and drops a database with a
# new name of its own, and never restores over an existing one. After a failure
# the scratch database is kept for inspection.
set -eu

: "${RESTORE_ADMIN_URL:?RESTORE_ADMIN_URL is required}"
die() { echo "restore-check: $*" >&2; exit 1; }

[ $# -eq 1 ] || die "usage: RESTORE_ADMIN_URL=... restore-check.sh FILE.dump"
dump=$1
base=${dump%.dump}
[ "$base" != "$dump" ] || die "expected a .dump file"
for file in "$dump" "$base.counts" "$base.sha256"; do
  [ -s "$file" ] || die "missing or empty: $file"
done

if command -v sha256sum >/dev/null 2>&1; then actual=$(sha256sum "$dump"); else actual=$(shasum -a 256 "$dump"); fi
[ "${actual%% *}" = "$(cat "$base.sha256")" ] || die "checksum mismatch: $dump is damaged or incomplete"

scratch=restore_check_$(date -u +%Y%m%d%H%M%S)_$$
scratch_url=$(printf '%s\n' "$RESTORE_ADMIN_URL" |
  sed -nE "s#^(postgres(ql)?://[^/?]+)(/[^?]*)?(\\?.*)?\$#\\1/$scratch\\4#p")
[ -n "$scratch_url" ] || die "RESTORE_ADMIN_URL must look like postgresql://user@host:port/database"

work=$(mktemp -d)
created=false
finish() {
  status=$?
  rm -rf "$work"
  if [ "$status" -ne 0 ] && [ "$created" = true ]; then
    echo "restore-check: FAILED; kept database $scratch for inspection" >&2
  fi
}
trap finish EXIT
trap 'exit 1' HUP INT TERM

# CREATE DATABASE fails if the name exists, so nothing can be overwritten.
psql "$RESTORE_ADMIN_URL" -X -q -v ON_ERROR_STOP=1 -c "CREATE DATABASE $scratch TEMPLATE template0"
created=true
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$scratch_url" "$dump"

psql "$scratch_url" -X -q -At -F '	' -v ON_ERROR_STOP=1 >"$work/counts" <<'SQL'
SELECT format('SELECT %L, count(*) FROM %I.%I', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY schemaname, tablename
\gexec
SQL
# Sorted here because the two servers may use different collations.
LC_ALL=C sort "$base.counts" >"$work/expected"
LC_ALL=C sort "$work/counts" >"$work/restored"
diff "$work/expected" "$work/restored" >&2 || die "row counts differ (< backup, > restored)"

psql "$RESTORE_ADMIN_URL" -X -q -v ON_ERROR_STOP=1 -c "DROP DATABASE $scratch"
created=false
awk -F '	' '{ rows += $2 } END { printf "restore verified: %d tables, %d rows\n", NR, rows }' "$work/restored"
