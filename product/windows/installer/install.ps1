<#
.SYNOPSIS
  Personal/family install of KinGuard on a child's Windows 10/11 PC. Run as Administrator from the PARENT account,
  in the folder produced by build.ps1.

.DESCRIPTION
  1. Checks there is a separate parent admin account and makes the child account a standard user.
  2. Copies binaries to C:\Program Files\KinGuard (optionally signs them with a self-signed certificate).
  3. Writes config to HKLM\SOFTWARE\KinGuard.
  4. Installs two LocalSystem services (KinGuard + KinGuardWatchdog) with: automatic start, restart-on-failure,
     a service DACL that lets only SYSTEM/Administrators stop or reconfigure them, and Safe Mode registration.
  5. Applies browser/OS policies (DoH off, SafeSearch, YouTube restrict, proxy lock, guest mode off, extensions blocked).
  6. Pairs with the parent's account (pairing code from the parent app) and starts the services, which point all
     adapters' DNS at the local filter on 127.0.0.1 once it is answering.
  7. Starts the visible tray app for every user at logon (HKLM Run key).

.EXAMPLE
  .\install.ps1 -ChildAccount sara -PairingCode ABCD1234 -ServerUrl https://kinguard.example.org -SelfSign
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string[]]$ChildAccount,
  # Omit on upgrade/re-install if this PC is already paired.
  [ValidatePattern('^[A-Za-z0-9]{8}$')] [string]$PairingCode,
  [Parameter(Mandatory)] [Uri]$ServerUrl,
  [string]$TimeZone = 'Asia/Dubai',
  [ValidateSet('disconnect', 'logoff')] [string]$LockAction = 'disconnect',
  [switch]$SelfSign,
  [switch]$AllowExtensions,
  [switch]$SkipMakeStandardUser
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'KinGuard.Common.ps1')
Assert-Admin

$src = $PSScriptRoot
foreach ($f in 'KinGuard.Service.exe', 'KinGuard.Tray.exe') {
  if (-not (Test-Path (Join-Path $src $f))) { throw "$f not found next to install.ps1 - run build.ps1 first and run install.ps1 from installer\out." }
}

Write-Host '== 1/7 Accounts' -ForegroundColor Cyan
$adminGroup = Get-AdminGroupName
$usersGroup = Get-UsersGroupName
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name.Split('\')[-1]
foreach ($c in $ChildAccount) {
  $name = $c.Split('\')[-1]
  if ($name -ieq $me) { throw "You are signed in as the child account '$name'. Sign in with a separate parent administrator account." }
  $u = Get-LocalUser -Name $name -ErrorAction SilentlyContinue
  if (-not $u) { Write-Warning "Local account '$name' not found (Microsoft/work accounts appear as their local name; check 'net user')." ; continue }
}
$admins = Get-LocalGroupMember -Group $adminGroup | Where-Object { $_.ObjectClass -eq 'User' }
$otherAdmins = $admins | Where-Object { $n = $_.Name.Split('\')[-1]; -not ($ChildAccount | Where-Object { $_.Split('\')[-1] -ieq $n }) }
if (-not $otherAdmins) { throw 'No administrator other than the child account exists. Create a parent admin account with a password first.' }
if (-not $SkipMakeStandardUser) {
  foreach ($c in $ChildAccount) {
    $name = $c.Split('\')[-1]
    $isAdmin = $admins | Where-Object { $_.Name.Split('\')[-1] -ieq $name }
    if ($isAdmin) {
      Remove-LocalGroupMember -Group $adminGroup -Member $name
      Write-Host "  '$name' removed from $adminGroup (now a standard user). Takes effect at next sign-in." -ForegroundColor Yellow
    }
    if (-not (Get-LocalGroupMember -Group $usersGroup -Member $name -ErrorAction SilentlyContinue)) {
      Add-LocalGroupMember -Group $usersGroup -Member $name -ErrorAction SilentlyContinue
    }
  }
}
# UAC: standard users must enter admin credentials (never silently elevate). 3 = prompt for credentials on secure desktop.
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name ConsentPromptBehaviorUser -Value 3 -Type DWord
Set-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA -Value 1 -Type DWord

Write-Host '== 2/7 Files' -ForegroundColor Cyan
foreach ($s in $KG.Service, $KG.Watchdog) {
  if (Get-Service $s -ErrorAction SilentlyContinue) {
    # Upgrade: open a maintenance window so the stop isn't reported as tampering.
    New-Item $KG.ConfigKey -Force | Out-Null
    Set-ItemProperty $KG.ConfigKey -Name MaintenanceUntil -Value ([DateTimeOffset]::UtcNow.AddMinutes(10).ToString('o'))
    Stop-Service $s -Force -ErrorAction SilentlyContinue
  }
}
Get-Process KinGuard.Tray -ErrorAction SilentlyContinue | Stop-Process -Force
New-Item $KG.InstallDir -ItemType Directory -Force | Out-Null
Copy-Item (Join-Path $src '*') $KG.InstallDir -Recurse -Force -Exclude 'install.ps1'
$svcExe = Join-Path $KG.InstallDir 'KinGuard.Service.exe'
$trayExe = Join-Path $KG.InstallDir 'KinGuard.Tray.exe'

if ($SelfSign) {
  # Personal use only: a self-signed code-signing cert trusted on THIS machine. Not a substitute for EV signing if distributed.
  $cert = Get-ChildItem Cert:\LocalMachine\My | Where-Object { $_.Subject -eq $KG.CertSubject -and $_.NotAfter -gt (Get-Date) } | Select-Object -First 1
  if (-not $cert) {
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject $KG.CertSubject -CertStoreLocation Cert:\LocalMachine\My `
      -KeyExportPolicy NonExportable -KeyUsage DigitalSignature -NotAfter (Get-Date).AddYears(5)
    foreach ($store in 'Root', 'TrustedPublisher') {
      $st = New-Object Security.Cryptography.X509Certificates.X509Store($store, 'LocalMachine'); $st.Open('ReadWrite'); $st.Add($cert); $st.Close()
    }
  }
  Get-ChildItem $KG.InstallDir -Include *.exe, KinGuard*.dll -Recurse | ForEach-Object {
    $r = Set-AuthenticodeSignature -FilePath $_.FullName -Certificate $cert -HashAlgorithm SHA256
    if ($r.Status -ne 'Valid') { Write-Warning "signing $($_.Name): $($r.StatusMessage)" }
  }
  Write-Host "  Signed with self-signed certificate $($cert.Thumbprint)."
}

Write-Host '== 3/7 Configuration' -ForegroundColor Cyan
New-Item $KG.ConfigKey -Force | Out-Null
Set-ItemProperty $KG.ConfigKey -Name ServerUrl -Value $ServerUrl.AbsoluteUri
New-ItemProperty $KG.ConfigKey -Name ChildAccounts -PropertyType MultiString -Value $ChildAccount -Force | Out-Null
Set-ItemProperty $KG.ConfigKey -Name DefaultTimeZone -Value $TimeZone
Set-ItemProperty $KG.ConfigKey -Name LockAction -Value $LockAction
New-ItemProperty $KG.ConfigKey -Name BlockBrowserExtensions -PropertyType DWord -Value ([int](-not $AllowExtensions)) -Force | Out-Null
Set-ItemProperty $KG.ConfigKey -Name MaintenanceUntil -Value ([DateTimeOffset]::UtcNow.AddMinutes(10).ToString('o'))
if (-not [Diagnostics.EventLog]::SourceExists('KinGuard')) { New-EventLog -LogName Application -Source KinGuard }

Write-Host '== 4/7 Services (hardened)' -ForegroundColor Cyan
foreach ($def in @(@{ Name = $KG.Service; Bin = "`"$svcExe`""; Display = 'KinGuard Family Safety' },
                   @{ Name = $KG.Watchdog; Bin = "`"$svcExe`" --watchdog"; Display = 'KinGuard Watchdog' })) {
  if (-not (Get-Service $def.Name -ErrorAction SilentlyContinue)) {
    New-Service -Name $def.Name -BinaryPathName $def.Bin -DisplayName $def.Display -StartupType Automatic `
      -Description 'Parental controls (visible to the child). Managed by the parent account.' | Out-Null
  } else {
    sc.exe config $def.Name binPath= $def.Bin start= auto | Out-Null
  }
  # Restart 5 s after any failure/kill, three times, counter reset daily; also restart on non-crash stops with error.
  sc.exe failure $def.Name reset= 86400 actions= restart/5000/restart/5000/restart/30000 | Out-Null
  sc.exe failureflag $def.Name 1 | Out-Null
  # DACL: SYSTEM + Administrators full control; interactive/service/authenticated users may only query status.
  # (No RP/WP/DT = cannot start/stop/pause; no DC/WD/WO = cannot reconfigure.)
  sc.exe sdset $def.Name 'D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWLOCRRC;;;IU)(A;;CCLCSWLOCRRC;;;SU)(A;;CCLCSWLOCRRC;;;AU)' | Out-Null
  # Also start in Safe Mode (minimal and with networking), so Safe Mode is detected and child sessions stay locked.
  foreach ($mode in 'Minimal', 'Network') {
    $k = "HKLM:\SYSTEM\CurrentControlSet\Control\SafeBoot\$mode\$($def.Name)"
    New-Item $k -Force | Out-Null
    Set-ItemProperty $k -Name '(default)' -Value 'Service'
  }
}
# Lock down the install folder: Administrators/SYSTEM full, Users read+execute only (default for Program Files, enforced).
icacls $KG.InstallDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null

Write-Host '== 5/7 Browser and DNS policies' -ForegroundColor Cyan
Set-KinGuardPolicies -BlockExtensions (-not $AllowExtensions)
Write-Host '  DoH disabled (Edge/Chrome/Firefox/Windows), SafeSearch + YouTube Restricted forced, user proxies locked,'
Write-Host ('  guest mode/new profiles off' + $(if ($AllowExtensions) { '.' } else { ', browser extensions blocked.' }))

Write-Host '== 6/7 Pairing' -ForegroundColor Cyan
if ($PairingCode) {
  & $svcExe pair --code $PairingCode.ToUpperInvariant() --server $ServerUrl.AbsoluteUri
  if ($LASTEXITCODE -ne 0) { throw 'Pairing failed. Create a fresh code in the parent app and re-run.' }
} elseif (Test-Path (Join-Path $KG.DataDir 'device-token.bin')) {
  Write-Host '  Already paired - keeping existing pairing.'
} else {
  throw 'This PC is not paired yet: pass -PairingCode (8 characters, from the parent app).'
}

Remove-ItemProperty $KG.ConfigKey -Name MaintenanceUntil -ErrorAction SilentlyContinue
Start-Service $KG.Service
Start-Service $KG.Watchdog

# The service only repoints adapter DNS after its filter is listening; confirm it answers.
$ok = $false
for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { Resolve-DnsName -Name 'example.com' -Server 127.0.0.1 -DnsOnly -QuickTimeout -ErrorAction Stop | Out-Null; $ok = $true } catch { }
}
if ($ok) {
  Write-Host '  Local DNS filter is answering on 127.0.0.1; adapters are being pointed at it by the service.'
  try {
    Resolve-DnsName -Name 'use-application-dns.net' -Server 127.0.0.1 -DnsOnly -ErrorAction Stop
    Write-Warning 'Firefox DoH canary resolved - web filtering may be off in the parent app (it is only blocked while filtering is on).'
  } catch { Write-Host '  Firefox DoH canary blocked (NXDOMAIN) - OK.' }
} else {
  Write-Warning 'Local DNS filter did not answer (port 53 busy? see README troubleshooting). Adapter DNS left unchanged; app/time rules still apply.'
}

Write-Host '== 7/7 Tray app (visible to the child)' -ForegroundColor Cyan
Set-ItemProperty $KG.RunKey -Name 'KinGuardTray' -Value "`"$trayExe`""

Write-Host ''
Write-Host 'KinGuard is installed.' -ForegroundColor Green
Write-Host "Next: sign in as $($ChildAccount -join ', ') - the disclosure window appears; read it together with your child."
Write-Host 'Windows 11 may hide the icon under the ^ arrow: drag it onto the taskbar (Settings > Personalization > Taskbar > Other system tray icons > KinGuard: On).'
Write-Host 'Remember: keep the parent admin password private; set a BIOS/UEFI password and disable USB boot (see README checklist).'
