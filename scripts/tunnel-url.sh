#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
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
