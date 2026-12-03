param(
  [switch]$Unregister
)

$ErrorActionPreference = "Stop"
$taskName = "Portico contracts sync"
if ($Unregister) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed scheduled task '$taskName'."
  exit 0
}

$repo = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$script = Join-Path $repo "scripts\contracts-sync.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-ExecutionPolicy Bypass -File `"$script`""
$daily = New-ScheduledTaskTrigger -Daily -At 06:00
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $daily -Settings $settings -Force | Out-Null
Write-Host "Registered '$taskName' daily at 06:00. If the PC was off, StartWhenAvailable runs it at the next logon."
Write-Host "It runs $script"
