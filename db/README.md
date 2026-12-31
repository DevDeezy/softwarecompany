# Pórtico local stack

Postgres, a small JSON API, a BASE (dados.gov.pt) ingestion worker, and an optional Cloudflare Tunnel. The static site in `platform/` keeps using mock data until `NEXT_PUBLIC_API_URL` is set at build time. This folder does not change the GitHub Pages workflow.

## Run Pórtico backend on your machine

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) (macOS, Windows, or Linux). A Cloudflare account is optional: without one you get a temporary `*.trycloudflare.com` URL; with one, and with `diogomendes.me` on Cloudflare DNS, you can pin `api.diogomendes.me`.

From the repository root:

```bash
git fetch origin cursor/portico-milestone-2-1ac4
git checkout cursor/portico-milestone-2-1ac4
cp db/.env.example .env
```

Edit `.env` if you want. The example password and `JWT_SECRET` are enough for a demo. Leave `IMPIC_API_TOKEN` empty unless IMPIC has issued you a BASE API V2 token. Leave `TUNNEL_TOKEN` empty for a quick tunnel.

macOS / Linux:

```bash
./scripts/start.sh
```

Windows PowerShell:

```powershell
.\scripts\start.ps1
```

That is `docker compose -f docker-compose.yml -f docker-compose.dev.yml --profile dev --profile tunnel up -d --build`. The dev file is what binds Postgres and the API to `127.0.0.1`. It starts:

- Postgres 16, reachable only at `127.0.0.1:5432`
- a one-shot migrate + seed
- the API, reachable only at `127.0.0.1:8080`
- Adminer at `127.0.0.1:8081`
- the ingestion daemon (cron, default every 6 hours)
- cloudflared

No host ports (API and Postgres stay on the Docker network, only the tunnel is public):

```bash
./scripts/start.sh --tunnel-only
```

That is `docker compose --profile tunnel up -d --build`, with no host ports.

```powershell
.\scripts\start.ps1 --tunnel-only
```

### Find the public URL

Quick tunnels print a random hostname that changes every restart.

macOS / Linux:

```bash
./scripts/tunnel-url.sh
```

Windows PowerShell:

```powershell
.\scripts\tunnel-url.ps1
```

Check it with `curl https://<that-host>/api/v1/health`. When `TUNNEL_TOKEN` is set, both scripts print that the address is the hostname configured in Cloudflare and exit successfully.

Named tunnel: in the Cloudflare Zero Trust dashboard create a tunnel, set the public hostname (for example `api.diogomendes.me`) to `http://api:8080`, and put the token in `.env` as `TUNNEL_TOKEN`. Restart with `./scripts/start.sh`. The connector uses that token instead of a quick tunnel.

### First BASE sync

The daemon does not download the yearly file until the cron fires or you enqueue a job. Run it once yourself (about 66 MB for 2026, a few minutes):

```bash
docker compose run --no-deps --rm ingestion sync --full --year 2026
```

PowerShell is the same command. `--no-deps` leaves the Postgres container that `start.sh` already created alone. Without it, Compose recreates Postgres from `docker-compose.yml` only and drops the `127.0.0.1:5432` binding until the next `./scripts/start.sh`. The named volume keeps the data either way.

Run it again without `--full` to confirm incremental behaviour (`0` new, the previous rows unchanged). Re-map stored snapshots without downloading:

```bash
docker compose run --no-deps --rm ingestion reprocess
```

### Contracts (contratos)

The anúncios worker is unchanged. Contracts live in their own table and are not pulled by the 6-hour anúncios cron. On a machine that already runs the stack:

```bash
docker compose run --no-deps --rm ingestion contracts --full --year 2026
```

That downloads `contratos2026.zip` from dados.gov.pt (about 70 MB; the JSON inside is about 655 MB) and upserts every contract. Run it again to confirm the second pass reports `newCount: 0`.

The incremental command refreshes the yearly file when dados.gov.pt has a newer copy:

```bash
docker compose run --no-deps --rm ingestion contracts
```

Catch up only the missing publication days from the BASE search page (`POST /Base4/pt/resultados/`). The window starts the day after `max(publication_date)` already stored for that table and ends today, and one run never asks for more than 7 days. Requests are sequential, with 3–5 seconds between them. A null body, 403, 404, 429, or a block page is retried once after 30 seconds; if it happens again the run stops and logs `BASE refused, stopping until next run`. The client identifies itself as `Portico/1.0 (+https://www.diogomendes.me)`. `--days` is only that cap (1–7, default 7). The same flag fills announcements into `tenders`. The yearly file import does not call BASE.

```bash
docker compose run --no-deps --rm ingestion contracts --portal --days 7
docker compose run --no-deps --rm ingestion sync --portal --days 7
```

Diário da República, Série II, Parte L. The daily task runs the last 3 days. A one-off backfill covers up to 30 days:

```bash
docker compose run --no-deps --rm ingestion dr --days 3
docker compose run --no-deps --rm ingestion dr --days 30
```

The client identifies itself as `Portico/1.0 (+https://www.diogomendes.me)`, waits 3–5 seconds between requests, and stops on refusal. Announcements are matched to existing `tenders` rows by the DR announcement number so a later dados.gov.pt import updates the same row.

`scripts/contracts-sync.sh` and `scripts/contracts-sync.ps1` refresh dados.gov.pt announcements and contracts, catch up Diário da República, then run the BASE portal gap for contracts and announcements. They run once a day from the scheduled task. If the contract gap stops, the announcement gap does not start. Windows, after `.\scripts\start.ps1`, register a daily task at 06:00 local time. It does not need an administrator account. If the PC was off at 06:00, StartWhenAvailable runs the task when it is next available:

```powershell
.\scripts\register-contracts-task.ps1
```

The task runs `scripts\contracts-sync.ps1`, which appends to `logs\contracts-sync.log` and skips when Docker or the Postgres container is not running. Remove it with:

```powershell
.\scripts\register-contracts-task.ps1 -Unregister
```

Linux or macOS cron, from the repository root:

```
0 6 * * * cd /path/to/softwarecompany && ./scripts/contracts-sync.sh
```

`logs/` is gitignored.

### Connect with psql

```bash
psql "postgres://portico:portico@127.0.0.1:5432/portico"
```

Apply the SQL by hand instead of compose, if you already have Postgres 16:

```bash
psql "postgres://portico:portico@127.0.0.1:5432/portico" -v ON_ERROR_STOP=1 -f db/migrations/0001_init.sql
psql "postgres://portico:portico@127.0.0.1:5432/portico" -v ON_ERROR_STOP=1 -f db/seed.sql
```

### Switch the live site to the API

The Pages workflow does not set `NEXT_PUBLIC_API_URL`, so https://www.diogomendes.me/softwarecompany/platform/ stays on mock data.

When the tunnel hostname is stable, add a repository variable `NEXT_PUBLIC_API_URL` (for example `https://api.diogomendes.me`) and pass it into the platform build in `.github/workflows/deploy.yml`. Rebuild Pages. Until that variable exists at build time, the client never calls the API.

### Security

The sign-in is the same passwordless profile picker as the front end. Anyone who can reach the API can choose Inês, Miguel, or Rita. That is acceptable for this demo and not acceptable for real company data. Rotate `JWT_SECRET` if the URL was shared. Do not publish port 5432. The tunnel profile does not bind Postgres or the API on the host; the dev profile binds both to `127.0.0.1` only.

## Schema

| Table | What it holds |
| --- | --- |
| `schema_migrations` | Applied SQL file names. |
| `plans` | Core, Plus, Full, Enterprise prices and seat caps. |
| `alvara_categories` | IMPIC categories. |
| `alvara_subcategories` | IMPIC subcategories used by the mock alvará. |
| `alvara_classes` | Class ceilings from Portaria n.º 212/2022. |
| `districts` | Portuguese distritos and the two autonomous regions. |
| `companies` | Contracting firms using Pórtico. |
| `subscriptions` | The company's current plan. |
| `users` | People, with role `admin`, `gestor`, or `colaborador`. |
| `password_reset_tokens` | One-hour password reset tokens. Only the SHA-256 hash is stored. |
| `company_qualifications` | Alvará subcategory and class held by a company. |
| `tenders` | Normalised anúncios. Unique on `(source, external_id)`. |
| `tender_alvara_requirements` | Required or inferred alvará subcategory. |
| `base_snapshots` | Raw JSON, sha256, `fetched_at`, for diffing and reprocess. |
| `contratos` | Awarded contracts, optional link to a tender. Not filled by this ingestion. |
| `proposals` | Bid drafts. Status `rascunho`, `em-revisao`, or `submetida`. |
| `proposal_versions` | Section text as JSONB. |
| `vault_documents` | Cofre files: issuer, validity, `file_ref`. |
| `proposal_documents` | Proposal ↔ document. |
| `subcontractors` | Subcontractor firms. |
| `subcontractor_documents` | Documents collected from them. |
| `alert_rules` | Match rules (subcategories, classes, districts, minimum value). |
| `alerts` | Inbox items. |
| `reminder_prefs` | Deadline reminder windows per company. |
| `sync_state` | Per-source cursor (file URL, Last-Modified, last status). |
| `jobs` | Queue of sync requests from the API. |
| `job_runs` | One row per sync or reprocess, with counts and the V2 token status. |

## Ingestion

Primary source, no token: the public-domain IMPIC dataset on dados.gov.pt, `anuncios{YYYY}.json` for the requested year. Files are refreshed about weekly. The client retries with backoff, stores `Last-Modified`, and sends `If-Modified-Since` on the next run. Each record is hashed (sha256 of canonical JSON) into `base_snapshots`. Unchanged hashes are not written again.

Secondary source: `https://www.base.gov.pt/APIBase2V2` operation `GetInfoAnuncio`, header `_AcessToken` from `IMPIC_API_TOKEN`. If the variable is empty the run records `IMPIC token missing — using dados.gov.pt yearly files only` and continues. A rejected or unreachable V2 call is recorded the same way and does not fail the file import.

Alvará categories are not in BASE. A small CPV-prefix table in `ingestion/src/mapper.ts` suggests a subcategory and marks it `inferred`. Construction-relevant rows (CPV division 45, plus division 71) are flagged; every anúncio is still stored. District is left null: the yearly file has no distrito field.

The legacy `http://www.base.gov.pt/base2/rest/anuncios` endpoint is not used.

## API

`http://127.0.0.1:8080/api/v1`

- `GET /health`
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`
- `GET /users` (admin)
- `GET /me`
- `GET /tenders` and `GET /tenders/:id` (Bearer token)
- `GET|POST /proposals`, `GET|PATCH|DELETE /proposals/:id`
- `POST /admin/sync`, `GET /admin/sync/status` (admin)

Core cannot read or write proposals. Colaborador can read them and cannot write. Admin and gestor on Plus, Full, or Enterprise can write.

Seeded admin: Inês Carvalho, `22222222-2222-4222-8222-222222222201`.
