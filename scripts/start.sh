#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env ]; then
  cp db/.env.example .env
  echo "Created .env from db/.env.example"
fi
set -a
# shellcheck disable=SC1091
source .env
set +a
files=(-f docker-compose.yml)
profiles=(tunnel)
if [ "${1:-}" = "--tunnel-only" ]; then
  :
else
  files+=(-f docker-compose.dev.yml)
  profiles+=(dev)
fi
args=()
for file in "${files[@]}"; do
  args+=("$file")
done
for profile in "${profiles[@]}"; do
  args+=(--profile "$profile")
done
docker compose "${args[@]}" up -d --build
echo
echo "API (dev profile): http://127.0.0.1:8080/api/v1/health"
echo "Postgres (dev profile): 127.0.0.1:5432"
if printf '%s\n' "${profiles[@]}" | grep -qx tunnel; then
  echo "Looking for the quick-tunnel URL (may take a few seconds)..."
  ./scripts/tunnel-url.sh || true
fi
