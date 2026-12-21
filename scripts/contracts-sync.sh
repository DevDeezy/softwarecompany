#!/usr/bin/env bash
# Incremental contracts sync for cron. Skips when Docker or Postgres is down.
set -u
cd "$(dirname "$0")/.."
mkdir -p logs
LOG="logs/contracts-sync.log"
stamp() { date -u +"%Y-%m-%dT%H:%M:%SZ"; }

{
  echo "[$(stamp)] start"
  if ! docker info >/dev/null 2>&1; then
    echo "[$(stamp)] Docker is not running; skipping contracts sync."
    exit 0
  fi
  if ! docker compose ps --status running --format '{{.Service}}' | grep -qx postgres; then
    echo "[$(stamp)] Postgres container is not running; skipping contracts sync."
    exit 0
  fi
  if [ -f .env ]; then
    set -a
    # shellcheck disable=SC1091
    source .env
    set +a
  fi
  fail=0
  docker compose run --no-deps --rm ingestion sync || fail=1
  docker compose run --no-deps --rm ingestion contracts || fail=1
  docker compose run --no-deps --rm ingestion dr --days 7 || fail=1
  if ! docker compose run --no-deps --rm ingestion contracts --portal --days 7; then
    fail=1
    echo "[$(stamp)] portal contracts stopped; not starting the announcement catch-up"
    docker compose run --no-deps --rm ingestion notify-alerts || fail=1
    echo "[$(stamp)] exit ${fail}"
    exit "$fail"
  fi
  docker compose run --no-deps --rm ingestion sync --portal --days 7 || fail=1
  docker compose run --no-deps --rm ingestion notify-alerts || fail=1
  echo "[$(stamp)] exit ${fail}"
  exit "$fail"
} >>"$LOG" 2>&1
