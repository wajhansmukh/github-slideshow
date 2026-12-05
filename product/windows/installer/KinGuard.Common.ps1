# Shared helpers for install.ps1 / uninstall.ps1. Windows PowerShell 5.1 compatible.

$KG = @{
  InstallDir    = Join-Path $env:ProgramFiles 'KinGuard'
  DataDir       = Join-Path $env:ProgramData 'KinGuard'
  ConfigKey     = 'HKLM:\SOFTWARE\KinGuard'
  RunKey        = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
  Service       = 'KinGuard'
  Watchdog      = 'KinGuardWatchdog'
  CertSubject   = 'CN=KinGuard Family Self-Signed Code Signing'
}

function Assert-Admin {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  if (-not ([Security.Principal.WindowsPrincipal]$id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from an elevated PowerShell (Run as administrator), signed in as the PARENT account.'
  }
}

function Get-AdminGroupName {
  # S-1-5-32-544 = BUILTIN\Administrators (name is localized, e.g. "المسؤولون" on Arabic Windows)
  $sid = New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')
  return $sid.Translate([Security.Principal.NTAccount]).Value.Split('\')[-1]
}

function Get-UsersGroupName {
  $sid = New-Object Security.Principal.SecurityIdentifier('S-1-5-32-545')
  return $sid.Translate([Security.Principal.NTAccount]).Value.Split('\')[-1]
}

# Browser / OS policies that close DNS & SafeSearch loopholes. Mirrors KinGuard.Core.Web.BrowserPolicies (the service
# re-applies the authoritative set every 5 minutes and when the parent changes web settings).
function Get-KinGuardPolicyValues([bool]$SafeSearch = $true, [bool]$YoutubeRestricted = $true, [bool]$BlockExtensions = $true) {
  $v = @()
  foreach ($k in 'HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'HKLM:\SOFTWARE\Policies\Google\Chrome') {
    $v += ,@($k, 'DnsOverHttpsMode', 'String', 'off')
    $v += ,@($k, 'BuiltInDnsClientEnabled', 'DWord', 0)
    $v += ,@($k, 'ProxyMode', 'String', 'system')
    $v += ,@($k, 'BrowserGuestModeEnabled', 'DWord', 0)
    $v += ,@($k, 'BrowserAddPersonEnabled', 'DWord', 0)
    if ($BlockExtensions) { $v += ,@("$k\ExtensionInstallBlocklist", '1', 'String', '*') }
    if ($SafeSearch) { $v += ,@($k, 'ForceGoogleSafeSearch', 'DWord', 1) }
    if ($YoutubeRestricted) { $v += ,@($k, 'ForceYouTubeRestrict', 'DWord', 2) }
  }
  if ($SafeSearch) { $v += ,@('HKLM:\SOFTWARE\Policies\Microsoft\Edge', 'ForceBingSafeSearch', 'DWord', 2) }
  $v += ,@('HKLM:\SOFTWARE\Policies\Mozilla\Firefox\DNSOverHTTPS', 'Enabled', 'DWord', 0)
  $v += ,@('HKLM:\SOFTWARE\Policies\Mozilla\Firefox\DNSOverHTTPS', 'Locked', 'DWord', 1)
  $v += ,@('HKLM:\SOFTWARE\Policies\Mozilla\Firefox\Proxy', 'Mode', 'String', 'system')
  $v += ,@('HKLM:\SOFTWARE\Policies\Mozilla\Firefox\Proxy', 'Locked', 'DWord', 1)
  if ($BlockExtensions) { $v += ,@('HKLM:\SOFTWARE\Policies\Mozilla\Firefox', 'ExtensionSettings', 'String', '{"*":{"installation_mode":"blocked"}}') }
  $v += ,@('HKLM:\SOFTWARE\Policies\Microsoft\Windows NT\DNSClient', 'DoHPolicy', 'DWord', 1)
  $v += ,@('HKLM:\SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\Internet Settings', 'ProxySettingsPerUser', 'DWord', 0)
  return $v
}

function Set-KinGuardPolicies([bool]$BlockExtensions = $true) {
  foreach ($e in (Get-KinGuardPolicyValues -BlockExtensions $BlockExtensions)) {
    if (-not (Test-Path $e[0])) { New-Item -Path $e[0] -Force | Out-Null }
    New-ItemProperty -Path $e[0] -Name $e[1] -PropertyType $e[2] -Value $e[3] -Force | Out-Null
  }
}

function Remove-KinGuardPolicies {
  foreach ($e in (Get-KinGuardPolicyValues)) {
    if (Test-Path $e[0]) { Remove-ItemProperty -Path $e[0] -Name $e[1] -ErrorAction SilentlyContinue }
  }
}
