$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
if (-not (Test-Path .env)) {
  Copy-Item db/.env.example .env
  Write-Host "Created .env from db/.env.example"
}
Get-Content .env | ForEach-Object {
  if ($_ -match '^\s*#' -or $_ -match '^\s*$') { return }
  $name, $value = $_.Split('=', 2)
  Set-Item -Path "Env:$name" -Value $value
}
$composeArgs = @("-f", "docker-compose.yml")
$profiles = @("tunnel")
if ($args[0] -ne "--tunnel-only") {
  $composeArgs += @("-f", "docker-compose.dev.yml")
  $profiles += "dev"
}
foreach ($profile in $profiles) { $composeArgs += @("--profile", $profile) }
docker compose @composeArgs up -d --build
Write-Host ""
Write-Host "API (dev profile): http://127.0.0.1:8080/api/v1/health"
Write-Host "Postgres (dev profile): 127.0.0.1:5432"
if ($profiles -contains "tunnel") {
  Write-Host "Looking for the quick-tunnel URL..."
  & "$PSScriptRoot/tunnel-url.ps1"
}
