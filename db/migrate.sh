#!/bin/bash
# Apply SQL migrations once, then the idempotent seed.
set -euo pipefail

: "${POSTGRES_USER:?}"
: "${POSTGRES_PASSWORD:?}"
: "${POSTGRES_DB:?}"

export PGPASSWORD="$POSTGRES_PASSWORD"
PSQL=(psql -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1)

echo "waiting for postgres"
for _ in $(seq 1 60); do
  if pg_isready -h postgres -U "$POSTGRES_USER" -d "$POSTGRES_DB" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"

shopt -s nullglob
files=(/migrations/*.sql)
if [ ${#files[@]} -eq 0 ]; then
  echo "no migrations found in /migrations" >&2
  exit 1
fi

for file in "${files[@]}"; do
  version="$(basename "$file")"
  already="$("${PSQL[@]}" -tAc "SELECT 1 FROM schema_migrations WHERE version = '$version'")"
  if [ "$already" = "1" ]; then
    echo "skip $version"
    continue
  fi
  echo "apply $version"
  "${PSQL[@]}" -f "$file"
  "${PSQL[@]}" -c "INSERT INTO schema_migrations (version) VALUES ('$version')"
done

if [ -f /seed/seed.sql ]; then
  echo "apply seed"
  "${PSQL[@]}" -f /seed/seed.sql
fi

echo "database ready"
