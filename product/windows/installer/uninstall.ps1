<#
.SYNOPSIS
  Removes KinGuard (parent only — requires Administrator). Restores DNS, removes browser policies, services, files.
.EXAMPLE
  .\uninstall.ps1                 # full removal
  .\uninstall.ps1 -KeepData       # keep %ProgramData%\KinGuard (pairing, usage, queued events)
  .\uninstall.ps1 -RemoveCertificate
#>
[CmdletBinding()]
param([switch]$KeepData, [switch]$RemoveCertificate, [switch]$KeepChildStandardUser = $true)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'KinGuard.Common.ps1')
Assert-Admin

# 1. Maintenance window: the stop below is intentional, so neither the service nor the watchdog reports agent_stopped.
New-Item $KG.ConfigKey -Force | Out-Null
Set-ItemProperty $KG.ConfigKey -Name MaintenanceUntil -Value ([DateTimeOffset]::UtcNow.AddMinutes(15).ToString('o'))

# 2. Restore DNS + remove policies first, while the binary is still there.
$svcExe = Join-Path $KG.InstallDir 'KinGuard.Service.exe'
foreach ($s in $KG.Watchdog, $KG.Service) { Stop-Service $s -Force -ErrorAction SilentlyContinue }
if (Test-Path $svcExe) { & $svcExe cleanup }
Get-NetAdapter -ErrorAction SilentlyContinue | ForEach-Object { Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction SilentlyContinue }
Remove-KinGuardPolicies

# 3. Services + Safe Mode registration.
foreach ($s in $KG.Watchdog, $KG.Service) {
  if (Get-Service $s -ErrorAction SilentlyContinue) { sc.exe delete $s | Out-Null }
  foreach ($mode in 'Minimal', 'Network') { Remove-Item "HKLM:\SYSTEM\CurrentControlSet\Control\SafeBoot\$mode\$s" -Force -ErrorAction SilentlyContinue }
}

# 4. Tray autostart + running trays.
Remove-ItemProperty $KG.RunKey -Name 'KinGuardTray' -ErrorAction SilentlyContinue
Get-Process KinGuard.Tray -ErrorAction SilentlyContinue | Stop-Process -Force

# 5. Files and config.
Start-Sleep -Seconds 2
Remove-Item $KG.InstallDir -Recurse -Force -ErrorAction SilentlyContinue
if (-not $KeepData) { Remove-Item $KG.DataDir -Recurse -Force -ErrorAction SilentlyContinue }
Remove-Item $KG.ConfigKey -Recurse -Force -ErrorAction SilentlyContinue

if ($RemoveCertificate) {
  foreach ($store in 'My', 'Root', 'TrustedPublisher') {
    Get-ChildItem "Cert:\LocalMachine\$store" | Where-Object { $_.Subject -eq $KG.CertSubject } | Remove-Item -Force
  }
}

Write-Host 'KinGuard removed. DNS is back on DHCP/automatic and browser policies are cleared.' -ForegroundColor Green
Write-Host 'The child account was left as a standard user (recommended). Also remove this device in the parent app.'
