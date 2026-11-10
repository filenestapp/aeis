#!/usr/bin/env sh
set -eu

: "${RAG_DATABASE_URL:?RAG_DATABASE_URL is required}"

for migration in /rag-migrations/*.sql; do
  echo "applying ${migration}"
  psql "$RAG_DATABASE_URL" -v ON_ERROR_STOP=1 -f "$migration"
done
