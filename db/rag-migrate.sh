#!/usr/bin/env sh
# Migrations for the RAG vector database. Same commands as migrate.sh.
set -eu

: "${RAG_DATABASE_URL:?RAG_DATABASE_URL is required}"

DATABASE_URL=$RAG_DATABASE_URL
MIGRATIONS_DIR=${RAG_MIGRATIONS_DIR:-/rag-migrations}
LEDGER_TABLE=rag_schema_migrations
export DATABASE_URL MIGRATIONS_DIR LEDGER_TABLE
exec sh "$(dirname "$0")/migrate.sh" "$@"
