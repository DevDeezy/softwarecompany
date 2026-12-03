#!/usr/bin/env bash
# Hit the API routes used by the local stack. DATABASE_URL is not required.
set -euo pipefail
BASE="${API_BASE:-http://127.0.0.1:8080}"
STAMP="$(date +%s)"
EMAIL="smoke-${STAMP}@example.com"

echo "health"
curl -fsS "$BASE/api/v1/health"
echo

echo "tenders unauthorized"
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/tenders")"
test "$code" = "401"

echo "register"
TOKEN="$(curl -fsS -X POST "$BASE/api/v1/auth/register" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"senha-segura-10\",\"name\":\"Smoke Test\",\"companyName\":\"Empresa Smoke\"}" \
  | python3 -c 'import json,sys; body=json.load(sys.stdin); assert body["user"]["role"]=="admin"; print(body["token"])')"
AUTH=(-H "authorization: Bearer $TOKEN")

echo "login bad password"
code="$(curl -s -o /tmp/portico-login.json -w '%{http_code}' -X POST "$BASE/api/v1/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"errada-demais\"}")"
test "$code" = "401"
python3 -c 'import json; body=json.load(open("/tmp/portico-login.json")); assert "Credenciais inválidas" in body["message"]'

echo "login"
curl -fsS -X POST "$BASE/api/v1/auth/login" -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"senha-segura-10\"}" >/dev/null

echo "me"
curl -fsS "$BASE/api/v1/auth/me" "${AUTH[@]}" | python3 -c 'import json,sys; assert json.load(sys.stdin)["user"]["role"]=="admin"'

echo "users admin"
curl -fsS "$BASE/api/v1/users" "${AUTH[@]}" | python3 -c 'import json,sys; data=json.load(sys.stdin)["data"]; assert len(data)>=1'

echo "tenders search"
curl -fsS "$BASE/api/v1/tenders?q=4521&status=open&sort=deadline-asc&contractType=empreitada&limit=5&offset=0" "${AUTH[@]}" \
  | python3 -c 'import json,sys; body=json.load(sys.stdin); assert "total" in body and isinstance(body["data"], list); assert body["limit"]==5; print("tenders", body["total"])'

echo "tenders invalid filter"
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/tenders?contractType=nope" "${AUTH[@]}")"
test "$code" = "400"

echo "contracts"
curl -fsS "$BASE/api/v1/contracts?limit=5&sort=published-desc" "${AUTH[@]}" \
  | python3 -c 'import json,sys; body=json.load(sys.stdin); assert "total" in body and isinstance(body["data"], list); print("contracts", body["total"])'
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/contracts")"
test "$code" = "401"

echo "proposals"
curl -fsS "$BASE/api/v1/proposals" "${AUTH[@]}" >/dev/null

echo "admin sync"
curl -fsS "$BASE/api/v1/admin/sync/status" "${AUTH[@]}" >/dev/null

echo "smoke ok"
