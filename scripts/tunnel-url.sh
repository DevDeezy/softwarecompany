#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -z "${TUNNEL_TOKEN+x}" ] && [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [ -n "${TUNNEL_TOKEN:-}" ]; then
  echo "Named tunnel: TUNNEL_TOKEN is set. The public address is the hostname configured in Cloudflare, not a trycloudflare.com URL."
  exit 0
fi

echo "Looking for the quick-tunnel URL (may take a few seconds)..."
for _ in $(seq 1 30); do
  url="$(docker compose logs cloudflared 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -n 1 || true)"
  if [ -n "$url" ]; then
    echo "$url"
    exit 0
  fi
  sleep 2
done
echo "No trycloudflare.com URL in the cloudflared logs yet." >&2
exit 1
