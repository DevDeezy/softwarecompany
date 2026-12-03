#!/usr/bin/env bash
# Hit every /api/v1 route against a local API. DATABASE_URL must reach Postgres.
set -euo pipefail
BASE="${API_BASE:-http://127.0.0.1:8080}"

json() { python3 -c 'import json,sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1"; }

echo "health"
curl -fsS "$BASE/api/v1/health" | tee /tmp/portico-health.json
echo

echo "users"
USERS="$(curl -fsS "$BASE/api/v1/users")"
echo "$USERS" | python3 -c 'import json,sys; data=json.load(sys.stdin)["data"]; assert len(data)==6, len(data); print("users", len(data))'
INES="$(echo "$USERS" | python3 -c 'import json,sys; print(next(u["id"] for u in json.load(sys.stdin)["data"] if u["email"].startswith("ines")))')"
RITA="$(echo "$USERS" | python3 -c 'import json,sys; print(next(u["id"] for u in json.load(sys.stdin)["data"] if u["email"].startswith("rita")))')"

echo "select-profile"
TOKEN="$(curl -fsS -X POST "$BASE/api/v1/auth/select-profile" -H 'content-type: application/json' -d "{\"userId\":\"$INES\"}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')"
AUTH=(-H "authorization: Bearer $TOKEN")

echo "me"
curl -fsS "$BASE/api/v1/me" "${AUTH[@]}" | python3 -c 'import json,sys; assert json.load(sys.stdin)["user"]["role"]=="admin"'

echo "tenders unauthorized"
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/tenders")"
test "$code" = "401"

echo "tenders"
curl -fsS "$BASE/api/v1/tenders?q=Celas&region=Coimbra&limit=5" "${AUTH[@]}" | python3 -c 'import json,sys; body=json.load(sys.stdin); assert body["total"]>=1; print(body["data"][0]["id"])' > /tmp/portico-tender-id
TENDER="$(cat /tmp/portico-tender-id)"
curl -fsS "$BASE/api/v1/tenders/$TENDER" "${AUTH[@]}" >/dev/null

echo "proposals"
curl -fsS "$BASE/api/v1/proposals" "${AUTH[@]}" >/dev/null
CREATED="$(curl -fsS -X POST "$BASE/api/v1/proposals" "${AUTH[@]}" -H 'content-type: application/json' -d "{\"tenderId\":\"$TENDER\",\"title\":\"Proposta de teste\",\"sections\":{\"preco\":\"1 euro\"}}")"
PID="$(echo "$CREATED" | python3 -c 'import json,sys; print(json.load(sys.stdin)["proposal"]["id"])')"
curl -fsS "$BASE/api/v1/proposals/$PID" "${AUTH[@]}" >/dev/null
curl -fsS -X PATCH "$BASE/api/v1/proposals/$PID" "${AUTH[@]}" -H 'content-type: application/json' -d '{"status":"em-revisao","note":"teste"}' >/dev/null
curl -fsS -X DELETE "$BASE/api/v1/proposals/$PID" "${AUTH[@]}" -o /dev/null -w '%{http_code}\n' | grep -q 204

echo "colaborador is read-only"
RTOKEN="$(curl -fsS -X POST "$BASE/api/v1/auth/select-profile" -H 'content-type: application/json' -d "{\"userId\":\"$RITA\"}" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')"
curl -fsS "$BASE/api/v1/proposals" -H "authorization: Bearer $RTOKEN" >/dev/null
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/v1/proposals" -H "authorization: Bearer $RTOKEN" -H 'content-type: application/json' -d "{\"tenderId\":\"$TENDER\",\"title\":\"nao\"}")"
test "$code" = "403"

echo "admin sync"
curl -fsS "$BASE/api/v1/admin/sync/status" "${AUTH[@]}" >/dev/null
curl -fsS -X POST "$BASE/api/v1/admin/sync" "${AUTH[@]}" -H 'content-type: application/json' -d '{"year":2026}' | python3 -c 'import json,sys; assert json.load(sys.stdin)["job"]["status"]=="queued"'

echo "smoke ok"
