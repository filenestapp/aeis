#!/usr/bin/env sh
# Back up one database: a pg_dump custom-format file, the exact row count of
# every table taken from the same snapshot, and a SHA-256 of the dump.
#
#   DATABASE_URL=... backup.sh OUTPUT_DIR LABEL
#
# Writes LABEL-<UTC time>.dump, .counts and .sha256. Only reads the database.
# pg_dump must be at least as new as the server.
set -eu
umask 077

: "${DATABASE_URL:?DATABASE_URL is required}"
die() { echo "backup: $*" >&2; exit 1; }

[ $# -eq 2 ] || die "usage: DATABASE_URL=... backup.sh OUTPUT_DIR LABEL"
label=$2
case $label in *[!A-Za-z0-9_-]*|'') die "LABEL may only contain letters, digits, _ and -" ;; esac
mkdir -p "$1"
output=$(cd "$1" && pwd)
base=$output/$label-$(date -u +%Y%m%dT%H%M%SZ)
[ ! -e "$base.dump" ] || die "$base.dump already exists"

work=$(mktemp -d "$output/.backup.XXXXXX")
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM

# The psql session keeps its snapshot open while pg_dump runs, so the counts and
# the dump describe the same moment even while the application is writing.
export DATABASE_URL BACKUP_WORK="$work"
psql "$DATABASE_URL" -X -q -At -F '	' -v ON_ERROR_STOP=1 -o "$work/counts" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snapshot \gset
\setenv BACKUP_SNAPSHOT :snapshot
\! pg_dump "$DATABASE_URL" --format=custom --snapshot="$BACKUP_SNAPSHOT" --file="$BACKUP_WORK/dump" && touch "$BACKUP_WORK/dumped"
SELECT format('SELECT %L, count(*) FROM %I.%I', schemaname || '.' || tablename, schemaname, tablename)
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY schemaname, tablename
\gexec
COMMIT;
SQL
[ -f "$work/dumped" ] || die "pg_dump failed; nothing was saved"
[ -s "$work/counts" ] || die "the database has no tables; nothing was saved"

if command -v sha256sum >/dev/null 2>&1; then sha256sum "$work/dump"; else shasum -a 256 "$work/dump"; fi |
  cut -d' ' -f1 >"$work/sha256"

mv "$work/counts" "$base.counts"
mv "$work/sha256" "$base.sha256"
mv "$work/dump" "$base.dump"
echo "$base.dump"
