$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not $env:TUNNEL_TOKEN -and (Test-Path .env)) {
  Get-Content .env | ForEach-Object {
    if ($_ -match '^\s*#' -or $_ -match '^\s*$') { return }
    $name, $value = $_.Split('=', 2)
    if ($name -eq 'TUNNEL_TOKEN') { $env:TUNNEL_TOKEN = $value }
  }
}

if ($env:TUNNEL_TOKEN) {
  Write-Output "Named tunnel: TUNNEL_TOKEN is set. The public address is the hostname configured in Cloudflare, not a trycloudflare.com URL."
  exit 0
}

Write-Host "Looking for the quick-tunnel URL (may take a few seconds)..."
for ($i = 0; $i -lt 30; $i++) {
  $logs = docker compose logs cloudflared 2>&1 | Out-String
  $match = [regex]::Matches($logs, "https://[a-z0-9-]+\.trycloudflare\.com")
  if ($match.Count -gt 0) {
    Write-Output $match[$match.Count - 1].Value
    exit 0
  }
  Start-Sleep -Seconds 2
}
Write-Error "No trycloudflare.com URL in the cloudflared logs yet."
exit 1
