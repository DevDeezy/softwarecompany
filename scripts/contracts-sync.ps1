$ErrorActionPreference = "Continue"
Set-Location (Join-Path $PSScriptRoot "..")
New-Item -ItemType Directory -Force -Path logs | Out-Null
$log = Join-Path (Get-Location) "logs\contracts-sync.log"
function Write-Log([string]$message) {
  $line = "[{0}] {1}" -f (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"), $message
  Add-Content -Path $log -Value $line
}

Write-Log "start"
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Log "Docker is not running; skipping contracts sync."
  exit 0
}
$services = docker compose ps --status running --format "{{.Service}}"
if ($LASTEXITCODE -ne 0 -or -not ($services -split "`n" | Where-Object { $_.Trim() -eq "postgres" })) {
  Write-Log "Postgres container is not running; skipping contracts sync."
  exit 0
}
if (Test-Path .env) {
  Get-Content .env | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -match '^\s*$') { return }
    $name, $value = $_.Split('=', 2)
    Set-Item -Path "Env:$name" -Value $value
  }
}
$fail = 0
docker compose run --no-deps --rm ingestion sync *>> $log
if ($LASTEXITCODE -ne 0) { $fail = 1 }
docker compose run --no-deps --rm ingestion contracts *>> $log
if ($LASTEXITCODE -ne 0) { $fail = 1 }
docker compose run --no-deps --rm ingestion dr --days 7 *>> $log
if ($LASTEXITCODE -ne 0) { $fail = 1 }
docker compose run --no-deps --rm ingestion contracts --portal --days 7 *>> $log
if ($LASTEXITCODE -ne 0) {
  $fail = 1
  Write-Log "portal contracts stopped; not starting the announcement catch-up"
  docker compose run --no-deps --rm ingestion notify-alerts *>> $log
  if ($LASTEXITCODE -ne 0) { $fail = 1 }
  Write-Log "exit $fail"
  exit $fail
}
docker compose run --no-deps --rm ingestion sync --portal --days 7 *>> $log
if ($LASTEXITCODE -ne 0) { $fail = 1 }
docker compose run --no-deps --rm ingestion notify-alerts *>> $log
if ($LASTEXITCODE -ne 0) { $fail = 1 }
Write-Log "exit $fail"
exit $fail
