#!/usr/bin/env sh
# Apply pending SQL migrations once each, in filename order.
#
#   migrate.sh [up]                     apply pending files (default)
#   migrate.sh status                   list every file and its state; changes nothing
#   migrate.sh baseline --through FILE [--allow-unrecorded]
#                                       record files up to and including FILE as
#                                       already applied, without running them
#
# Environment: DATABASE_URL (required), MIGRATIONS_DIR (default /migrations),
# LEDGER_TABLE (default schema_migrations).
#
# Each migration already inserts its own row (version) into the ledger. This
# runner adds the file name and SHA-256, and a row without a checksum means the
# file was applied before tracking existed: "up" refuses to guess about those
# and asks for an explicit baseline.
set -eu
LC_ALL=C
export LC_ALL

: "${DATABASE_URL:?DATABASE_URL is required}"
MIGRATIONS_DIR=${MIGRATIONS_DIR:-/migrations}
LEDGER_TABLE=${LEDGER_TABLE:-schema_migrations}
LOCK_KEY=7236001

die() { echo "migrate: $*" >&2; exit 1; }

case $LEDGER_TABLE in *[!a-z_]*|'') die "invalid LEDGER_TABLE" ;; esac
[ -d "$MIGRATIONS_DIR" ] || die "no such directory: $MIGRATIONS_DIR"
MIGRATIONS_DIR=$(cd "$MIGRATIONS_DIR" && pwd)
case $MIGRATIONS_DIR in *"'"*|*\\*) die "unsupported character in MIGRATIONS_DIR" ;; esac

run_psql() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
query() { run_psql -At -c "$1"; }

checksum() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1
}

# A file with its own top-level transaction cannot be wrapped in another one.
# (A PL/pgSQL "BEGIN" has no semicolon, so it does not match.)
has_own_transaction() {
  grep -Eiq '^[[:space:]]*(BEGIN|COMMIT|ROLLBACK|START[[:space:]]+TRANSACTION)([[:space:]]+(WORK|TRANSACTION))?[[:space:]]*;' "$1"
}

command=${1:-up}
[ $# -eq 0 ] || shift
through=
allow_unrecorded=false
case $command in
  up|status) [ $# -eq 0 ] || die "$command takes no arguments" ;;
  baseline)
    while [ $# -gt 0 ]; do
      case $1 in
        --through) [ $# -ge 2 ] || die "--through needs a file name"; through=$2; shift 2 ;;
        --allow-unrecorded) allow_unrecorded=true; shift ;;
        *) die "unknown argument: $1" ;;
      esac
    done
    [ -n "$through" ] || die "baseline needs --through FILE, the last migration this database already has"
    [ -f "$MIGRATIONS_DIR/$through" ] || die "no such migration: $through" ;;
  *) die "unknown command: $command (use up, status or baseline)" ;;
esac

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM

for path in "$MIGRATIONS_DIR"/*.sql; do
  [ -f "$path" ] || die "no .sql files in $MIGRATIONS_DIR"
  name=${path##*/}
  case $name in *[!A-Za-z0-9_.-]*) die "unsupported file name: $name" ;; esac
  sum=$(checksum "$path")
  [ ${#sum} -eq 64 ] || die "cannot compute the checksum of $name"
  echo "$name $sum"
done >"$work/files"

# Read the ledger without changing the database: version|checksum, where the
# checksum is empty for rows written before tracking.
query "SELECT to_regclass('public.$LEDGER_TABLE') IS NOT NULL" >"$work/has_ledger"
query "SELECT count(*) FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = '$LEDGER_TABLE' AND column_name = 'checksum'" >"$work/has_checksum"
query "SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename <> '$LEDGER_TABLE'" >"$work/tables"
has_ledger=$(cat "$work/has_ledger")
has_checksum=$(cat "$work/has_checksum")
existing_tables=$(cat "$work/tables")
if [ "$has_ledger" = f ]; then
  : >"$work/ledger"
elif [ "$has_checksum" = 0 ]; then
  query "SELECT version || '|' FROM public.$LEDGER_TABLE ORDER BY version" >"$work/ledger"
else
  query "SELECT version || '|' || coalesce(checksum, '') FROM public.$LEDGER_TABLE ORDER BY version" >"$work/ledger"
fi

# state: applied | changed | untracked | pending
while read -r name sum; do
  row=$(grep -F "${name%.sql}|" "$work/ledger" | grep -E "^${name%.sql}\|" || true)
  if [ -z "$row" ]; then state=pending
  elif [ "${row#*|}" = "" ]; then state=untracked
  elif [ "${row#*|}" = "$sum" ]; then state=applied
  else state=changed
  fi
  echo "$state $name $sum"
done <"$work/files" >"$work/states"

ledger_ddl="CREATE TABLE IF NOT EXISTS public.$LEDGER_TABLE (
  version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.$LEDGER_TABLE ADD COLUMN IF NOT EXISTS filename text;
ALTER TABLE public.$LEDGER_TABLE ADD COLUMN IF NOT EXISTS checksum text;"

# Emit the start of a session that holds the migration lock and stops if the
# ledger changed after it was read above.
session_start() {
  rows=$(wc -l <"$work/ledger" | tr -d ' ')
  cat <<SQL
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DO \$\$ BEGIN
  IF NOT pg_try_advisory_lock($LOCK_KEY) THEN
    RAISE EXCEPTION 'another migration run holds the lock'; END IF;
END \$\$;
$ledger_ddl
DO \$\$ BEGIN
  IF (SELECT count(*) FROM public.$LEDGER_TABLE) <> $rows THEN
    RAISE EXCEPTION 'the migration ledger changed while starting; run again'; END IF;
END \$\$;
RESET client_min_messages;
SQL
}

record() {
  echo "INSERT INTO public.$LEDGER_TABLE(version, filename, checksum) VALUES ('${1%.sql}', '$1', '$2')
ON CONFLICT (version) DO UPDATE SET filename = EXCLUDED.filename, checksum = EXCLUDED.checksum;"
}

names_in_state() { awk -v s="$1" '$1 == s { print "  " $2 }' "$work/states"; }

fail_on_changed() {
  changed=$(names_in_state changed)
  [ -z "$changed" ] || die "already applied, but the file has changed since:
$changed
Restore the original file and put the change in a new migration."
}

case $command in
status)
  awk '{ printf "%-10s %s\n", $1, $2 }' "$work/states"
  ;;

up)
  fail_on_changed
  untracked=$(names_in_state untracked)
  if [ -n "$untracked" ]; then
    die "this database was migrated before checksums were tracked:
$untracked
Nothing was applied. Check what it really has, then run: baseline --through FILE"
  fi
  if ! grep -q '^applied ' "$work/states" && [ "$existing_tables" != 0 ]; then
    die "this database has $existing_tables tables but no migration history.
Nothing was applied. If it already has these migrations, run: baseline --through FILE"
  fi
  if ! grep -q '^pending ' "$work/states"; then
    echo "up to date"
    exit 0
  fi
  {
    session_start
    while read -r state name sum; do
      [ "$state" = pending ] || continue
      printf '%s\n' "\\echo applying $name"
      if has_own_transaction "$MIGRATIONS_DIR/$name"; then
        printf '%s\n' "\\i '$MIGRATIONS_DIR/$name'"
        record "$name" "$sum"
      else
        echo "BEGIN;"
        printf '%s\n' "\\i '$MIGRATIONS_DIR/$name'"
        record "$name" "$sum"
        echo "COMMIT;"
      fi
    done <"$work/states"
  } >"$work/run.sql"
  run_psql -o /dev/null -f "$work/run.sql"
  echo "applied $(grep -c '^pending ' "$work/states") migration(s)"
  ;;

baseline)
  fail_on_changed
  [ "$existing_tables" != 0 ] || die "this database has no tables, so there is nothing to baseline; run: up"
  : >"$work/unrecorded"
  : >"$work/count"
  {
    session_start
    echo "BEGIN;"
    while read -r state name sum; do
      case $state in
        pending) echo "  $name" >>"$work/unrecorded"; record "$name" "$sum"; echo x >>"$work/count" ;;
        untracked) record "$name" "$sum"; echo x >>"$work/count" ;;
      esac
      [ "$name" != "$through" ] || break
    done <"$work/states"
    echo "COMMIT;"
  } >"$work/run.sql"
  if [ -s "$work/unrecorded" ] && [ "$allow_unrecorded" = false ]; then
    die "this database has no record of ever running:
$(cat "$work/unrecorded")
Nothing was recorded. Pick an earlier --through, or, once you have checked that
their changes are really there, add --allow-unrecorded."
  fi
  run_psql -o /dev/null -f "$work/run.sql"
  echo "baselined $(wc -l <"$work/count" | tr -d ' ') migration(s) through $through; none were run"
  ;;
esac
