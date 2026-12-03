$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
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
