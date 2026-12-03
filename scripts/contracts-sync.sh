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
  docker compose run --no-deps --rm ingestion contracts
  status=$?
  echo "[$(stamp)] exit ${status}"
  exit "$status"
} >>"$LOG" 2>&1
