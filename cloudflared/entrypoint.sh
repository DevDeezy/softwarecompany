#!/bin/sh
set -eu
if [ -n "${TUNNEL_TOKEN:-}" ]; then
  exec cloudflared tunnel --no-autoupdate --protocol http2 run --token "$TUNNEL_TOKEN"
fi
exec cloudflared tunnel --no-autoupdate --protocol http2 --url "${TUNNEL_URL:-http://api:8080}"
